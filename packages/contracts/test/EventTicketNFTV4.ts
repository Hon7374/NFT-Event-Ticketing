import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '../types/hardhat.js';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { checkinTypes, proofDomain } from '../../shared/src/index.js';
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

describe('NFTicket V4 / ticket, admission and accounting requirements', () => {
  it('mints enumerable tokens and permits approved operator and safe transfers before cutoff', async () => {
    const { ticket, buyer, recipient, organizer } = await loadFixture(fixture);
    expect(await ticket.balanceOf(buyer.address)).eq(3);
    expect(await ticket.tokenOfOwnerByIndex(buyer.address, 0)).eq(1);
    expect(await ticket.ownerOf(1)).eq(buyer.address);
    expect(await ticket.tokenURI(1)).eq('local:first');
    await expect(ticket.connect(recipient).transferFrom(buyer.address, recipient.address, 1))
      .revertedWithCustomError(ticket, 'ERC721InsufficientApproval');
    await ticket.connect(buyer).approve(recipient.address, 1);
    await ticket.connect(recipient).transferFrom(buyer.address, recipient.address, 1);
    expect(await ticket.getApproved(1)).eq(ethers.ZeroAddress);
    expect(await ticket.ticketNonces(1)).eq(1);
    await ticket.connect(recipient).setApprovalForAll(organizer.address, true);
    await ticket['safeTransferFrom(address,address,uint256)'](recipient.address, buyer.address, 1);
    const rejector = await ethers.deployContract('RejectingReceiver');
    const target = await rejector.getAddress();
    await expect(ticket.connect(buyer)['safeTransferFrom(address,address,uint256)'](buyer.address, target, 1))
      .revertedWithCustomError(ticket, 'ERC721InvalidReceiver').withArgs(target);
    expect(await ticket.ownerOf(1)).eq(buyer.address);
    expect(await ticket.ticketNonces(1)).eq(2);
  });

  it('preserves V4 ownership and accounting if an ERC-721 receiver declines the middle of a batch', async () => {
    const { ticket } = await loadFixture(fixture);
    const receiver = await ethers.deployContract('V3ReceiverFixture', [await ticket.getAddress()]);
    const recipient = await receiver.getAddress();
    await expect(receiver.buy(1, 3, 2, { value: 3n * price }))
      .revertedWithCustomError(ticket, 'ERC721InvalidReceiver').withArgs(recipient);
    expect(await receiver.callbacks()).eq(0);
    expect(await ticket.totalSupply()).eq(3);
    expect(await ticket.purchasedBy(1, recipient)).eq(0);
    expect((await ticket.getEventDetails(1)).sold).eq(2);
    expect((await ticket.getEventFinancials(1)).gross).eq(2n * price);
    expect(await ticket.totalLiability()).eq(3n * price);
    await receiver.buy(1, 3, 0, { value: 3n * price });
    expect(await receiver.callbacks()).eq(3);
    expect(await ticket.ownerOf(4)).eq(recipient);
    expect(await ticket.ownerOf(6)).eq(recipient);
  });

  it('enforces cumulative wallet limits, exact payment, event capacity and independent inventories', async () => {
    const { ticket, buyer, recipient } = await loadFixture(fixture);
    await expect(ticket.connect(buyer).buyTicket(1, 0)).revertedWithCustomError(ticket, 'InvalidQuantity');
    await expect(ticket.connect(buyer).buyTicket(1, 1, { value: price + 1n })).revertedWithCustomError(ticket, 'IncorrectPayment');
    await ticket.connect(buyer).buyTicket(1, 3, { value: 3n * price });
    await ticket.connect(buyer).transferFrom(buyer.address, recipient.address, 1);
    await expect(ticket.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'WalletPurchaseLimitExceeded');
    await ticket.connect(recipient).buyTicket(1, 5, { value: 5n * price });
    const outsider = (await ethers.getSigners())[8]!;
    await expect(ticket.connect(outsider).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'SoldOut');
    await ticket.connect(buyer).buyTicket(2, 1, { value: price });
    expect(await ticket.purchasedBy(1, buyer.address)).eq(5);
    expect(await ticket.purchasedBy(2, buyer.address)).eq(2);
    expect(await ticket.totalLiability()).eq(12n * price);
  });

  it('checks sale half-open bounds and stores free-ticket ownership without liability', async () => {
    const { ticket, buyer, recipient } = await loadFixture(fixture);
    const sale = await time.latest() + 10;
    await ticket.createEvent(0, 2, 2, sale, sale + 10, sale + 7200, sale + 7300, 'local:free');
    await time.setNextBlockTimestamp(sale - 1);
    await expect(ticket.connect(buyer).buyTicket(3, 1)).revertedWithCustomError(ticket, 'SaleClosed');
    await time.setNextBlockTimestamp(sale);
    await expect(ticket.connect(buyer).buyTicket(3, 1)).to.emit(ticket, 'TicketPurchased');
    await time.setNextBlockTimestamp(sale + 9);
    await ticket.connect(recipient).buyTicket(3, 1);
    await time.setNextBlockTimestamp(sale + 10);
    await expect(ticket.connect(recipient).buyTicket(3, 1)).revertedWithCustomError(ticket, 'SaleClosed');
    expect(await ticket.ownerOf(4)).eq(buyer.address);
    expect((await ticket.getEventFinancials(3)).escrow).eq(0);
    await time.setNextBlockTimestamp(sale + 7300);
    await expect(ticket.connect(buyer).openDispute(3, 4, evidence)).revertedWithCustomError(ticket, 'InvalidEventData');
    expect(await ticket.totalLiability()).eq(3n * price);
  });

  it('keeps organizer administration and staff assignments scoped to their event', async () => {
    const { ticket, organizer, buyer, recipient } = await loadFixture(fixture);
    const role = await ticket.ORGANIZER_ROLE();
    const current = await time.latest();
    const event = [price, 10, 5, current, current + 90, current + 7200, current + 7300, 'local:third'] as const;
    await expect(ticket.connect(buyer).createEvent(...event)).revertedWithCustomError(ticket, 'AccessControlUnauthorizedAccount');
    await expect(ticket.connect(buyer).grantRole(role, buyer.address)).revertedWithCustomError(ticket, 'AccessControlUnauthorizedAccount');
    await ticket.grantRole(role, buyer.address);
    await ticket.connect(buyer).createEvent(...event);
    await expect(ticket.connect(buyer).setCheckinStaff(1, recipient.address, true)).revertedWithCustomError(ticket, 'NotEventOrganizer');
    await ticket.connect(buyer).setCheckinStaff(3, recipient.address, true);
    expect(await ticket.isCheckinStaff(3, recipient.address)).eq(true);
    expect(await ticket.isCheckinStaff(2, recipient.address)).eq(false);
    await ticket.connect(buyer).setCheckinStaff(3, recipient.address, false);
    expect(await ticket.isCheckinStaff(3, recipient.address)).eq(false);
    await ticket.connect(organizer).revokeRole(role, buyer.address);
    await expect(ticket.connect(buyer).createEvent(...event)).revertedWithCustomError(ticket, 'AccessControlUnauthorizedAccount');
  });

  it('validates check-in time, signer, nonce, domain and staff assignment against V4', async () => {
    const { ticket, buyer, recipient, eventEnd } = await loadFixture(fixture);
    const event = await ticket.getEventDetails(1);
    const open = Number(event.eventStart) - 3600;
    const address = await ticket.getAddress();
    const proof = { tokenId: 1, eventId: 1, nonce: 0, deadline: open + 50 };
    const send = (sig: string, nonce = 0, deadline = proof.deadline) =>
      ticket.connect(recipient).checkInWithProof(1, 1, nonce, deadline, sig);
    const good = await buyer.signTypedData(proofDomain(31337, address, 4), checkinTypes, proof);
    await ticket.setCheckinStaff(1, recipient.address, true);
    await time.setNextBlockTimestamp(open - 1);
    await expect(send(good)).revertedWithCustomError(ticket, 'OutsideCheckinWindow');
    await time.setNextBlockTimestamp(open);
    await expect(ticket.connect(recipient).checkInWithProof(1, 2, 0, proof.deadline, good))
      .revertedWithCustomError(ticket, 'WrongEvent');
    await expect(send(good, 1)).revertedWithCustomError(ticket, 'InvalidNonce');
    await expect(send(good, 0, open - 1)).revertedWithCustomError(ticket, 'ProofExpired');
    await expect(send(good, 0, open + 200)).revertedWithCustomError(ticket, 'ProofTooLong');
    for (const [domain, signer] of [
      [proofDomain(1, address, 4), buyer],
      [proofDomain(31337, recipient.address, 4), buyer],
      [proofDomain(31337, address, 4), recipient],
    ] as const) {
      await expect(send(await signer.signTypedData(domain, checkinTypes, proof))).revertedWithCustomError(ticket, 'InvalidSignature');
    }
    await ticket.setCheckinStaff(1, recipient.address, false);
    await expect(send(good)).revertedWithCustomError(ticket, 'UnauthorizedStaff');
    await ticket.setCheckinStaff(1, recipient.address, true);
    await expect(send(good)).to.emit(ticket, 'TicketCheckedIn');
    await expect(send(good)).revertedWithCustomError(ticket, 'TicketAlreadyUsed');
    await expect(ticket.connect(buyer).transferFrom(buyer.address, recipient.address, 1))
      .revertedWithCustomError(ticket, 'UsedTicketLocked');
    const later = { ...proof, tokenId: 2, deadline: eventEnd + 5 };
    const unused = await buyer.signTypedData(proofDomain(31337, address, 4), checkinTypes, later);
    await time.setNextBlockTimestamp(eventEnd);
    await expect(ticket.connect(recipient).checkInWithProof(2, 1, 0, later.deadline, unused))
      .revertedWithCustomError(ticket, 'OutsideCheckinWindow');
    expect(await ticket.ticketNonces(1)).eq(1);
    expect(await ticket.isTicketUsed(2)).eq(false);
  });

  it('rolls back a failed refund and preserves the balance and claims of another event', async () => {
    const { ticket, buyer, recipient, filingEnd } = await loadFixture(fixture);
    const rejector = await ethers.deployContract('RejectingReceiver');
    const rejectorAddress = await rejector.getAddress();
    await ticket.cancelEvent(1);
    await expect(ticket.connect(recipient).claimRefund(1, recipient.address)).revertedWithCustomError(ticket, 'NotTicketOwner');
    await expect(ticket.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.connect(buyer).claimRefund(1, rejectorAddress)).revertedWithCustomError(ticket, 'RefundTransferFailed');
    expect(await ticket.ticketNonces(1)).eq(0);
    expect(await ticket.totalLiability()).eq(3n * price);
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(2n * price);
    await ticket.connect(buyer).claimRefund(1, recipient.address);
    expect((await ticket.getRefundStatus(1)).refunded).eq(true);
    expect(await ticket.ticketNonces(1)).eq(1);
    await expect(ticket.connect(buyer).transferFrom(buyer.address, recipient.address, 1)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await time.setNextBlockTimestamp(filingEnd - 1);
    await expect(ticket.finalizeEvent(2)).revertedWithCustomError(ticket, 'SettlementUnavailable');
    await time.setNextBlockTimestamp(filingEnd);
    await expect(ticket.connect(recipient).finalizeEvent(2)).to.emit(ticket, 'RevenueReleased').withArgs(2, price);
    await expect(ticket.connect(recipient).withdrawEventRevenue(2, recipient.address)).revertedWithCustomError(ticket, 'NotEventOrganizer');
    await expect(ticket.withdrawEventRevenue(2, rejectorAddress)).revertedWithCustomError(ticket, 'WithdrawalFailed');
    expect((await ticket.getEventFinancials(2)).withdrawable).eq(price);
    await ticket.withdrawEventRevenue(2, recipient.address);
    expect((await ticket.getEventFinancials(2)).withdrawn).eq(price);
    expect(await ticket.totalLiability()).eq(price);
    expect(await ethers.provider.getBalance(await ticket.getAddress())).eq(price);
  });

  it('applies timeout to all paid entitlements even when only one of two buyers disputes', async () => {
    const { ticket, buyer, recipient, eventEnd, filingEnd } = await loadFixture(fixture);
    await ticket.connect(recipient).buyTicket(1, 1, { value: price });
    await time.setNextBlockTimestamp(eventEnd);
    await ticket.connect(buyer).openDispute(1, 1, evidence);
    await time.setNextBlockTimestamp(filingEnd + 14 * day);
    await ticket.resolveTimedOutDispute(1);
    expect(await ticket.disputeCount(1)).eq(1);
    expect(await ticket.disputeFiledByTicket(4)).eq(false);
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(3n * price);
    await expect(ticket.withdrawEventRevenue(1, recipient.address)).revertedWithCustomError(ticket, 'NothingToWithdraw');
    await ticket.connect(recipient).claimRefund(4, recipient.address);
    await ticket.connect(buyer).claimRefund(1, buyer.address);
    await ticket.connect(buyer).claimRefund(2, buyer.address);
    expect((await ticket.getEventFinancials(1)).refunded).eq(3n * price);
    expect(await ticket.totalLiability()).eq(price);
  });
});

describe('NFTicket V4 / concurrent capacity and Safe policy', () => {
  it('admits only one of two simultaneous purchases for the last seat', async () => {
    const { ticket, buyer, recipient } = await loadFixture(fixture);
    const now = await time.latest();
    await ticket.createEvent(price, 1, 1, now, now + 120, now + 7200, now + 7500, 'local:one-seat');
    await ethers.provider.send('evm_setAutomine', [false]);
    try {
      const first = await ticket.connect(buyer).buyTicket(3, 1, { value: price, gasLimit: 500000 });
      const second = await ticket.connect(recipient).buyTicket(3, 1, { value: price, gasLimit: 500000 });
      await ethers.provider.send('evm_mine', []);
      const results = await Promise.all([first, second].map(tx => ethers.provider.getTransactionReceipt(tx.hash)));
      const winner = results.find(result => result?.status === 1);
      expect(results.map(result => result?.status).sort()).deep.eq([0, 1]);
      expect(await ticket.ownerOf(4)).eq(winner!.from);
      expect((await ticket.getEventDetails(3)).sold).eq(1);
      expect((await ticket.getEventFinancials(3)).gross).eq(price);
      expect(await ticket.totalLiability()).eq(4n * price);
    } finally {
      await ethers.provider.send('evm_setAutomine', [true]);
    }
  });

  it('preserves one admission when two authorized staff submit the same proof in one block', async () => {
    const { ticket, organizer, buyer, recipient } = await loadFixture(fixture);
    const event = await ticket.getEventDetails(1);
    await ticket.setCheckinStaff(1, recipient.address, true);
    await time.increaseTo(Number(event.eventStart) - 3600);
    const deadline = await time.latest() + 50;
    const signature = await buyer.signTypedData(proofDomain(31337, await ticket.getAddress(), 4), checkinTypes,
      { tokenId: 1, eventId: 1, nonce: 0, deadline });
    await ethers.provider.send('evm_setAutomine', [false]);
    try {
      const results = [];
      for (const signer of [organizer, recipient]) {
        results.push(await ticket.connect(signer).checkInWithProof(1, 1, 0, deadline, signature, { gasLimit: 500000 }));
      }
      await ethers.provider.send('evm_mine', []);
      const receipts = await Promise.all(results.map(tx => ethers.provider.getTransactionReceipt(tx.hash)));
      expect(receipts.map(receipt => receipt?.status).sort()).deep.eq([0, 1]);
      expect(await ticket.isTicketUsed(1)).eq(true);
      expect(await ticket.ticketNonces(1)).eq(1);
    } finally {
      await ethers.provider.send('evm_setAutomine', [true]);
    }
  });

  for (const policy of ['threshold', 'module'] as const) {
    it(`rejects a resolution when the Safe ${policy} no longer meets V4 policy`, async () => {
      const { ticket, buyer, recipient, safe, authorize, owners, eventEnd, filingEnd } = await loadFixture(fixture);
      const address = await safe.getAddress();
      const configuration = policy === 'threshold'
        ? safe.interface.encodeFunctionData('changeThreshold', [1])
        : safe.interface.encodeFunctionData('enableModule', [recipient.address]);
      await (await authorize(address, configuration))();
      await time.increaseTo(eventEnd);
      await ticket.connect(buyer).openDispute(1, 1, evidence);
      await time.increaseTo(filingEnd);
      const data = ticket.interface.encodeFunctionData('resolveDispute', [1, 3000, decision]);
      const signatures = owners.slice(0, policy === 'threshold' ? 1 : 2);
      await expect((await authorize(await ticket.getAddress(), data, signatures))()).reverted;
      const money = await ticket.getEventFinancials(1);
      expect(await ticket.decisionHash(1)).eq(ethers.ZeroHash);
      expect(money.finalized).eq(false);
      expect(money.escrow).eq(2n * price);
    });
  }
});
