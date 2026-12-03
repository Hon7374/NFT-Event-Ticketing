import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '../types/hardhat.js';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';

const { ethers } = hre;
const filingWindow = 72 * 3600;
const resolutionWindow = 2 * 86400;
const price = 101n;
const evidence = ethers.id('synthetic evidence');

async function fixture() {
  const [organizer, buyer, transferee, signer1, signer2, signer3] = await ethers.getSigners();
  const court = await ethers.deployContract('PrototypeCourtFixture', [[signer1!.address, signer2!.address, signer3!.address]]);
  const ticket = await ethers.deployContract('EventTicketDisputePrototype',
    [organizer!.address, await court.getAddress(), resolutionWindow, 2500]);
  const saleStart = await time.latest() + 10;
  const saleEnd = saleStart + 360;
  const eventStart = saleEnd + 7200;
  const eventEnd = eventStart + 360;
  await ticket.createEvent(price, 20, 10, saleStart, saleEnd, eventStart, eventEnd, 'local:one');
  await ticket.createEvent(price, 20, 10, saleStart, saleEnd, eventStart, eventEnd, 'local:two');
  await time.increaseTo(saleStart);
  await ticket.connect(buyer!).buyTicket(1, 2, { value: 2n * price });
  await ticket.connect(buyer!).buyTicket(2, 1, { value: price });
  return { organizer: organizer!, buyer: buyer!, transferee: transferee!, signer1: signer1!, signer2: signer2!,
    court, ticket, eventEnd, filingEnd: eventEnd + filingWindow, target: await ticket.getAddress() };
}

describe('Dispute policy prototype', () => {
  it('holds revenue until filing closes and preserves the cancellation path', async () => {
    const { ticket, organizer, buyer, eventEnd, filingEnd } = await loadFixture(fixture);
    await ticket.cancelEvent(2);
    await ticket.connect(buyer).claimRefund(3, buyer.address);
    await time.increaseTo(eventEnd);
    await expect(ticket.finalizeEvent.staticCall(1)).revertedWithCustomError(ticket, 'SettlementUnavailable');
    await expect(ticket.withdrawEventRevenue(1, organizer.address)).revertedWithCustomError(ticket, 'EventNotFinalized');
    await time.setNextBlockTimestamp(filingEnd);
    await ticket.finalizeEvent(1);
    await ticket.withdrawEventRevenue(1, organizer.address);
    expect(await ticket.totalLiability()).eq(0);
  });

  it('reserves rounded refunds, scopes the dispute to one event and pays each eligible token once', async () => {
    const { ticket, court, organizer, buyer, transferee, signer1, signer2, eventEnd, filingEnd, target } = await loadFixture(fixture);
    await ticket.connect(buyer).approve(transferee.address, 1);
    await time.increaseTo(eventEnd);
    await expect(ticket.connect(transferee).fileDispute(1, evidence)).revertedWithCustomError(ticket, 'NotTicketOwner');
    await expect(ticket.connect(transferee).transferFrom(buyer.address, transferee.address, 1))
      .revertedWithCustomError(ticket, 'TransferCutoff');
    await ticket.connect(buyer).fileDispute(1, evidence);
    await expect(ticket.connect(buyer).fileDispute(1, evidence)).revertedWithCustomError(ticket, 'DisputeAlreadyFiled');
    await time.increaseTo(filingEnd);
    await expect(ticket.finalizeEvent(1)).revertedWithCustomError(ticket, 'DisputePending');
    await expect(ticket.resolveDispute(1, 3333)).revertedWithCustomError(ticket, 'CourtRequired');
    await court.connect(signer1).approve(target, 1, 3333);
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(0);
    await court.connect(signer2).approve(target, 1, 3333);
    const settled = await ticket.getEventFinancials(1);
    expect(settled.refundLiability).eq(66);
    expect(settled.withdrawable).eq(136);
    expect((await ticket.getEventFinancials(2)).escrow).eq(101);
    await ticket.withdrawEventRevenue(1, organizer.address);
    expect(await ticket.totalLiability()).eq(167);
    await expect(ticket.connect(buyer).claimRefund(1, await court.getAddress())).revertedWithCustomError(ticket, 'RefundTransferFailed');
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(66);
    await ticket.connect(buyer).claimRefund(1, buyer.address);
    await expect(ticket.connect(buyer).claimRefund(1, buyer.address)).revertedWithCustomError(ticket, 'TicketAlreadyRefunded');
    await ticket.connect(buyer).claimRefund(2, buyer.address);
    expect(await ticket.totalLiability()).eq(101);
    expect(await ethers.provider.getBalance(target)).eq(101);
  });

  it('allows timeout only at the configured deadline and applies it once', async () => {
    const { ticket, buyer, court, signer1, signer2, eventEnd, filingEnd, target } = await loadFixture(fixture);
    await time.increaseTo(eventEnd);
    await ticket.connect(buyer).fileDispute(1, evidence);
    await expect(ticket.resolveTimedOutDispute(1)).revertedWithCustomError(ticket, 'ResolutionWindowOpen');
    await time.increaseTo(filingEnd + resolutionWindow);
    await court.connect(signer1).approve(target, 1, 10000);
    await expect(court.connect(signer2).approve(target, 1, 10000)).revertedWithCustomError(ticket, 'ResolutionWindowClosed');
    await ticket.resolveTimedOutDispute(1);
    expect((await ticket.getEventFinancials(1)).refundLiability).eq(50);
    await expect(ticket.resolveTimedOutDispute(1)).revertedWithCustomError(ticket, 'EventAlreadyFinalized');
  });

  it('uses ownership at event end and enforces exact filing boundaries and evidence commitment', async () => {
    const { ticket, buyer, transferee, eventEnd, filingEnd } = await loadFixture(fixture);
    await expect(ticket.connect(buyer).fileDispute(1, evidence)).revertedWithCustomError(ticket, 'DisputeWindowClosed');
    await ticket.connect(buyer).transferFrom(buyer.address, transferee.address, 1);
    await ticket.cancelEvent(2);
    await time.increaseTo(eventEnd);
    await expect(ticket.connect(buyer).fileDispute(1, evidence)).revertedWithCustomError(ticket, 'NotTicketOwner');
    await expect(ticket.connect(transferee).fileDispute(1, ethers.ZeroHash)).revertedWithCustomError(ticket, 'InvalidEventData');
    await expect(ticket.connect(buyer).fileDispute(3, evidence)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await time.setNextBlockTimestamp(filingEnd);
    await expect(ticket.connect(transferee).fileDispute(1, evidence)).revertedWithCustomError(ticket, 'DisputeWindowClosed');
  });

  for (const ratio of [0, 1, 3000, 10000]) {
    it(`balances reserves and payout at ${ratio} basis points`, async () => {
      const { ticket, buyer, organizer, court, signer1, signer2, eventEnd, filingEnd, target } = await loadFixture(fixture);
      await time.increaseTo(eventEnd);
      await ticket.connect(buyer).fileDispute(1, evidence);
      await time.increaseTo(filingEnd);
      await court.connect(signer1).approve(target, 1, ratio);
      await court.connect(signer2).approve(target, 1, ratio);
      const payout = price * BigInt(ratio) / 10000n;
      const gross = 2n * price;
      const finance = await ticket.getEventFinancials(1);
      expect(finance.refundLiability).eq(payout * 2n);
      expect(finance.withdrawable).eq(gross - payout * 2n);
      if (payout) {
        await ticket.connect(buyer).claimRefund(1, buyer.address);
        await ticket.connect(buyer).claimRefund(2, buyer.address);
      } else {
        await expect(ticket.connect(buyer).claimRefund(1, buyer.address)).revertedWithCustomError(ticket, 'EventNotCancelled');
      }
      if (finance.withdrawable > 0n) await ticket.withdrawEventRevenue(1, organizer.address);
      const after = await ticket.getEventFinancials(1);
      expect(after.withdrawn + after.refunded).eq(gross);
      expect(after.refundLiability).eq(0);
      expect(await ticket.totalLiability()).eq(price);
      expect(await ethers.provider.getBalance(target)).eq(price);
    });
  }

  it('rejects court decisions outside the dispute scope and above the gross price', async () => {
    const { ticket, buyer, court, signer1, signer2, eventEnd, filingEnd, target } = await loadFixture(fixture);
    await time.increaseTo(eventEnd);
    await ticket.connect(buyer).fileDispute(1, evidence);
    await time.increaseTo(filingEnd);
    await court.connect(signer1).approve(target, 2, 3000);
    await expect(court.connect(signer2).approve(target, 2, 3000)).revertedWithCustomError(ticket, 'DisputeRequired');
    await court.connect(signer1).approve(target, 1, 10001);
    await expect(court.connect(signer2).approve(target, 1, 10001)).revertedWithCustomError(ticket, 'InvalidEventData');
    expect(await ticket.totalLiability()).eq(3n * price);
  });
});
