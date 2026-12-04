import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '../types/hardhat.js';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { deployLocalDisputeSafe } from '../scripts/local-safe.js';

const { ethers } = hre;
const evidence = ethers.id('Synthetic evidence');
const decision = ethers.id('Synthetic decision');
const price = 101n;
const day = 86400;
const safeTypes = {
  SafeTx: [
    { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'data', type: 'bytes' },
    { name: 'operation', type: 'uint8' }, { name: 'safeTxGas', type: 'uint256' },
    { name: 'baseGas', type: 'uint256' }, { name: 'gasPrice', type: 'uint256' },
    { name: 'gasToken', type: 'address' }, { name: 'refundReceiver', type: 'address' },
    { name: 'nonce', type: 'uint256' },
  ],
};

async function fixture() {
  const [organizer, buyer, recipient, signerA, signerB, signerC] = await ethers.getSigners();
  if (!organizer || !buyer || !recipient || !signerA || !signerB || !signerC) throw new Error('Missing test accounts');
  const owners = [signerA, signerB, signerC].sort((a, b) => a.address.toLowerCase().localeCompare(b.address.toLowerCase()));
  const safe = await deployLocalDisputeSafe(organizer, owners.map(owner => owner.address));
  const ticket = await ethers.deployContract('EventTicketNFTV4', [organizer.address, await safe.getAddress()]);
  const saleStart = await time.latest() + 10;
  const saleEnd = saleStart + 120;
  const eventStart = saleEnd + 7200;
  const eventEnd = eventStart + 120;
  for (const name of ['local:first', 'local:second']) {
    await ticket.createEvent(price, 10, 5, saleStart, saleEnd, eventStart, eventEnd, name);
  }
  await time.increaseTo(saleStart);
  await ticket.connect(buyer).buyTicket(1, 2, { value: 2n * price });
  await ticket.connect(buyer).buyTicket(2, 1, { value: price });
  const filingEnd = eventEnd + 3 * day;
  async function authorize(to: string, data: string, signers = owners.slice(0, 2), chainId = 31337) {
    const transaction = {
      to, value: 0n, data, operation: 0, safeTxGas: 0n, baseGas: 0n, gasPrice: 0n,
      gasToken: ethers.ZeroAddress, refundReceiver: ethers.ZeroAddress,
    };
    const nonce = await safe.getFunction('nonce')() as bigint;
    const domain = { chainId, verifyingContract: await safe.getAddress() };
    const signatures = await Promise.all(signers.map(signer => signer.signTypedData(domain, safeTypes, { ...transaction, nonce })));
    const args = [...Object.values(transaction), ethers.concat(signatures)];
    return () => safe.getFunction('execTransaction')(...args);
  }
  return { organizer, buyer, recipient, owners, safe, ticket, eventEnd, filingEnd, authorize };
}

describe('NFTicket V4 / local Safe governance', () => {
  it('binds each dispute to a paid entitlement at event end and locks transfer after cutoff', async () => {
    const { ticket, buyer, recipient, eventEnd } = await loadFixture(fixture);
    await expect(ticket.connect(buyer).openDispute(1, 1, evidence)).revertedWithCustomError(ticket, 'DisputeWindowClosed');
    await ticket.connect(buyer).transferFrom(buyer.address, recipient.address, 1);
    await ticket.connect(recipient).approve(buyer.address, 1);
    await time.setNextBlockTimestamp(eventEnd);
    await ticket.connect(recipient).openDispute(1, 1, evidence);
    await expect(ticket.connect(buyer).openDispute(1, 1, evidence)).revertedWithCustomError(ticket, 'NotTicketOwner');
    await expect(ticket.connect(buyer).openDispute(1, 3, evidence)).revertedWithCustomError(ticket, 'WrongEvent');
    await expect(ticket.connect(recipient).openDispute(1, 1, evidence)).revertedWithCustomError(ticket, 'DisputeAlreadyFiled');
    await expect(ticket.connect(recipient).transferFrom(recipient.address, buyer.address, 1)).revertedWithCustomError(ticket, 'TransferCutoff');
    expect(await ticket.disputeEvidence(1)).eq(evidence);
    expect(await ticket.disputeCount(1)).eq(1);
  });

  it('requires two Safe signatures and retains rounded refunds after organizer withdrawal', async () => {
    const { ticket, safe, organizer, buyer, owners, eventEnd, filingEnd, authorize } = await loadFixture(fixture);
    await time.increaseTo(eventEnd);
    await ticket.connect(buyer).openDispute(1, 1, evidence);
    await ticket.connect(buyer).openDispute(1, 2, evidence);
    await time.increaseTo(filingEnd);
    expect(await ticket.getGovernancePhase(1)).eq(5);
    await expect(ticket.finalizeEvent(1)).revertedWithCustomError(ticket, 'DisputePending');
    await expect(ticket.resolveDispute(1, 3333, decision)).revertedWithCustomError(ticket, 'CourtRequired');
    const target = await ticket.getAddress();
    const data = ticket.interface.encodeFunctionData('resolveDispute', [1, 3333, decision]);
    await expect((await authorize(target, data, owners.slice(0, 1)))()).reverted;
    await expect((await authorize(target, data, [owners[0]!, owners[0]!]))()).reverted;
    await expect((await authorize(target, data, owners.slice(0, 2), 1))()).reverted;
    const execute = await authorize(target, data);
    await expect(execute()).to.emit(ticket, 'DecisionRecorded').withArgs(1, decision, 3333);
    await expect(execute()).reverted;
    expect(await safe.getFunction('getThreshold')()).eq(2);
    expect(await ticket.decisionHash(1)).eq(decision);
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(66);
    expect((await ticket.getEventFinancials(1)).withdrawable).eq(136);
    await ticket.withdrawEventRevenue(1, organizer.address);
    await ticket.connect(buyer).claimRefund(1, buyer.address);
    await expect(ticket.connect(buyer).claimRefund(1, buyer.address)).revertedWithCustomError(ticket, 'TicketAlreadyRefunded');
    await ticket.connect(buyer).claimRefund(2, buyer.address);
    expect(await ticket.totalLiability()).eq(price);
    expect(await ethers.provider.getBalance(target)).eq(price);
    expect((await ticket.getEventFinancials(2)).escrow).eq(price);
  });

  it('allows any caller to execute the 100% timeout only at the resolution deadline', async () => {
    const { ticket, buyer, recipient, eventEnd, filingEnd } = await loadFixture(fixture);
    await time.increaseTo(eventEnd);
    await ticket.connect(buyer).openDispute(1, 1, evidence);
    await time.increaseTo(filingEnd);
    await expect(ticket.connect(recipient).resolveTimedOutDispute(1)).revertedWithCustomError(ticket, 'ResolutionWindowOpen');
    await time.setNextBlockTimestamp(filingEnd + 14 * day);
    await expect(ticket.connect(recipient).resolveTimedOutDispute(1))
      .to.emit(ticket, 'DisputeResolved').withArgs(1, 10000, 2n * price, true);
    await expect(ticket.resolveTimedOutDispute(1)).revertedWithCustomError(ticket, 'EventAlreadyFinalized');
    expect((await ticket.getEventFinancials(1)).withdrawable).eq(0);
    expect((await ticket.getRefundStatus(2)).amount).eq(price);
  });

  it('keeps resolution authority at two current Safe owners after rotation', async () => {
    const { ticket, buyer, recipient, safe, owners, authorize, eventEnd, filingEnd } = await loadFixture(fixture);
    const safeAddress = await safe.getAddress();
    const removed = owners[0]!;
    const safeOrder = await safe.getFunction('getOwners')() as string[];
    const index = safeOrder.indexOf(removed.address);
    const previous = index === 0 ? '0x0000000000000000000000000000000000000001' : safeOrder[index - 1]!;
    const rotate = safe.interface.encodeFunctionData('swapOwner', [previous, removed.address, recipient.address]);
    await (await authorize(safeAddress, rotate))();
    expect(await safe.getFunction('isOwner')(removed.address)).eq(false);
    expect(await safe.getFunction('isOwner')(recipient.address)).eq(true);
    expect(await safe.getFunction('getThreshold')()).eq(2);
    await time.increaseTo(eventEnd);
    await ticket.connect(buyer).openDispute(1, 1, evidence);
    await time.increaseTo(filingEnd);
    const resolution = ticket.interface.encodeFunctionData('resolveDispute', [1, 5000, decision]);
    await expect((await authorize(await ticket.getAddress(), resolution))()).reverted;
    const current = [owners[1]!, recipient].sort((a, b) => a.address.toLowerCase().localeCompare(b.address.toLowerCase()));
    await expect((await authorize(await ticket.getAddress(), resolution, current))()).to.emit(ticket, 'DecisionRecorded');
  });
});
