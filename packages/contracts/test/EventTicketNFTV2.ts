import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '../types/hardhat.js';
import { loadFixture, setBalance, time } from '@nomicfoundation/hardhat-network-helpers';
import { checkinTypes, proofDomain } from '../../shared/src/index.js';

const { ethers } = hre;

async function events() {
  const [organizer, buyer, nextOwner, staff] = await ethers.getSigners();
  const ticket = await ethers.deployContract('EventTicketNFTV2', [organizer!.address]);
  const now = await time.latest();
  const saleStart = now + 20, saleEnd = now + 600, eventStart = now + 7200, eventEnd = eventStart + 600;
  const price = ethers.parseEther('0.01');
  for (const [id, amount] of [price, price * 2n, 0n].entries()) {
    await ticket.createEvent(amount, 10, saleStart, saleEnd, eventStart, eventEnd, `event-${id + 1}`);
  }
  await ticket.setCheckinStaff(1, staff!.address, true);
  async function buy(id = 1, quantity = 1) {
    const e = await ticket.getEventDetails(id);
    return ticket.connect(buyer!).buyTicket(id, quantity, { value: e.price * BigInt(quantity) });
  }
  return { ticket, organizer: organizer!, buyer: buyer!, nextOwner: nextOwner!, staff: staff!, saleStart, saleEnd, eventStart, eventEnd, price, buy };
}

describe('EventTicketNFTV2 escrow, cancellation and settlement', () => {
  it('exposes complete ownership and escrow to each receiver callback for every batch size', async () => {
    for (let quantity = 1; quantity <= 10; quantity++) {
      const { ticket, saleStart, price, buy } = await loadFixture(events);
      const receiver = await ethers.deployContract('BatchReceiver', [await ticket.getAddress()]);
      await time.increaseTo(saleStart);
      await buy(2);
      await receiver.purchase(1, 2, quantity, 0, { value: price * BigInt(quantity) });
      expect(await receiver.callbacks()).eq(quantity);
      expect(await ticket.totalLiability()).eq(price * BigInt(quantity + 2));
    }
  });

  it('rolls back all mints and accounting when a later callback rejects the ticket', async () => {
    const { ticket, saleStart, price, buy, buyer } = await loadFixture(events);
    const address = await ticket.getAddress();
    const receiver = await ethers.deployContract('BatchReceiver', [address]);
    const receiverAddress = await receiver.getAddress();
    await time.increaseTo(saleStart);
    await buy(2);
    await expect(receiver.purchase(1, 2, 3, 3, { value: price * 3n }))
      .revertedWithCustomError(ticket, 'ERC721InvalidReceiver').withArgs(receiverAddress);
    expect(await receiver.callbacks()).eq(0);
    expect(await ticket.balanceOf(receiverAddress)).eq(0);
    expect(await ticket.totalSupply()).eq(1);
    expect((await ticket.getEventDetails(1)).sold).eq(0);
    expect((await ticket.getEventFinancials(1)).gross).eq(0);
    expect((await ticket.getEventFinancials(2)).escrow).eq(price * 2n);
    expect(await ticket.totalLiability()).eq(price * 2n);
    expect(await ethers.provider.getBalance(address)).eq(price * 2n);
    await buy();
    expect(await ticket.ownerOf(2)).eq(buyer.address);
    expect(await ticket.getTicketEvent(2)).eq(1);
  });

  it('distinguishes sales pause, sold out, admission and settlement boundaries', async () => {
    const { ticket, saleStart, saleEnd, eventStart, eventEnd, buy } = await loadFixture(events);
    expect(await ticket.getEventLifecycle(1)).eq(0);
    await time.increaseTo(saleStart);
    expect(await ticket.getEventLifecycle(1)).eq(1);
    await ticket.updateEventStatus(1, false);
    expect(await ticket.getEventLifecycle(1)).eq(2);
    await ticket.updateEventStatus(1, true);
    await buy(1, 10);
    expect(await ticket.getEventLifecycle(1)).eq(3);
    await time.increaseTo(saleEnd);
    expect(await ticket.getEventLifecycle(1)).eq(2);
    await time.increaseTo(eventStart);
    expect(await ticket.getEventLifecycle(1)).eq(4);
    await time.increaseTo(eventEnd);
    expect(await ticket.getEventLifecycle(1)).eq(4);
    await expect(ticket.finalizeEvent.staticCall(1)).revertedWithCustomError(ticket, 'SettlementUnavailable');
    await time.increaseTo(eventEnd + 1);
    expect(await ticket.getEventLifecycle(1)).eq(5);
  });

  it('locks cancelled sales, transfer, admission and organizer withdrawals', async () => {
    const { ticket, buyer, staff, organizer, nextOwner, saleStart, price, buy } = await loadFixture(events);
    await time.increaseTo(saleStart);
    await buy();
    const deadline = (await time.latest()) + 90;
    const proof = { tokenId: 1n, eventId: 1n, nonce: 0n, deadline };
    const signature = await buyer.signTypedData(proofDomain(31337, await ticket.getAddress()), checkinTypes, proof);
    await expect(ticket.connect(buyer).cancelEvent(1)).revertedWithCustomError(ticket, 'NotEventOrganizer');
    await expect(ticket.withdrawEventRevenue(1, organizer.address)).revertedWithCustomError(ticket, 'EventNotFinalized');
    await expect(ticket.cancelEvent(1)).to.emit(ticket, 'EventCancelled').withArgs(1, organizer.address);
    await expect(ticket.updateEventStatus(1, true)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.connect(buyer).transferFrom(buyer.address, nextOwner.address, 1)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.connect(staff).checkInWithProof(1, 1, 0, deadline, signature)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.finalizeEvent(1)).revertedWithCustomError(ticket, 'EventIsCancelled');
    await expect(ticket.withdrawEventRevenue(1, organizer.address)).revertedWithCustomError(ticket, 'EventIsCancelled');
  });

  it('refunds the current owner at the original price once and records the retained NFT', async () => {
    const { ticket, buyer, nextOwner, staff, saleStart, price, buy } = await loadFixture(events);
    await time.increaseTo(saleStart);
    await buy();
    await ticket.connect(buyer).transferFrom(buyer.address, nextOwner.address, 1);
    await ticket.connect(nextOwner).approve(staff.address, 1);
    await ticket.cancelEvent(1);
    await expect(ticket.connect(staff).claimRefund(1, staff.address)).revertedWithCustomError(ticket, 'NotTicketOwner');
    await expect(ticket.connect(buyer).claimRefund(1, buyer.address)).revertedWithCustomError(ticket, 'NotTicketOwner');
    const before = await ethers.provider.getBalance(staff.address);
    await expect(ticket.connect(nextOwner).claimRefund(1, staff.address)).to.emit(ticket, 'TicketRefunded').withArgs(1, 1, nextOwner.address, staff.address, price);
    expect(await ethers.provider.getBalance(staff.address)).eq(before + price);
    expect(await ticket.ownerOf(1)).eq(nextOwner.address);
    expect(await ticket.ticketNonces(1)).eq(2);
    expect((await ticket.getRefundStatus(1)).refunded).eq(true);
    await expect(ticket.connect(nextOwner).claimRefund(1, staff.address)).revertedWithCustomError(ticket, 'TicketAlreadyRefunded');
  });

  it('keeps failed payouts claimable and treats a zero-price ticket as zero liability', async () => {
    const { ticket, buyer, nextOwner, saleStart, price, buy } = await loadFixture(events);
    const rejector = await ethers.deployContract('RejectingReceiver');
    await time.increaseTo(saleStart);
    await buy();
    await buy(3);
    await ticket.cancelEvent(1);
    await ticket.cancelEvent(3);
    await expect(ticket.connect(buyer).claimRefund(1, await rejector.getAddress())).revertedWithCustomError(ticket, 'RefundTransferFailed');
    expect(await ticket.totalLiability()).eq(price);
    expect((await ticket.getRefundStatus(1)).claimable).eq(true);
    expect(await ticket.ticketNonces(1)).eq(0);
    await ticket.connect(buyer).claimRefund(1, nextOwner.address);
    await expect(ticket.connect(buyer).claimRefund(2, await rejector.getAddress())).to.emit(ticket, 'TicketRefunded').withArgs(3, 2, buyer.address, await rejector.getAddress(), 0);
    expect(await ticket.totalLiability()).eq(0);
  });

  it('isolates cancellations, refunds and withdrawals and excludes unsolicited ETH', async () => {
    const { ticket, buyer, nextOwner, saleStart, eventStart, eventEnd, price, buy } = await loadFixture(events);
    await time.increaseTo(saleStart);
    await buy(1, 2);
    await buy(2, 3);
    await ticket.cancelEvent(1);
    const address = await ticket.getAddress();
    // Model a balance surplus independently of the ticket payment path.
    await setBalance(address, price * 9n);
    const escrowA = await ticket.getEventFinancials(1);
    expect(escrowA.refundLiability).eq(price * 2n);
    expect((await ticket.getEventFinancials(2)).escrow).eq(price * 6n);
    await time.increaseTo(eventStart - 3600);
    await expect(ticket.cancelEvent.staticCall(2)).revertedWithCustomError(ticket, 'CancellationWindowClosed');
    await time.increaseTo(eventEnd + 1);
    await expect(ticket.connect(nextOwner).finalizeEvent(2)).to.emit(ticket, 'RevenueReleased').withArgs(2, price * 6n);
    await expect(ticket.finalizeEvent(2)).revertedWithCustomError(ticket, 'EventAlreadyFinalized');
    await expect(ticket.connect(buyer).withdrawEventRevenue(2, buyer.address)).revertedWithCustomError(ticket, 'NotEventOrganizer');
    await expect(ticket.withdrawEventRevenue(2, nextOwner.address)).to.emit(ticket, 'RevenueWithdrawn').withArgs(2, nextOwner.address, price * 6n);
    await expect(ticket.withdrawEventRevenue(2, nextOwner.address)).revertedWithCustomError(ticket, 'NothingToWithdraw');
    expect(await ticket.totalLiability()).eq(price * 2n);
    await ticket.connect(buyer).claimRefund(1, nextOwner.address);
    await ticket.connect(buyer).claimRefund(2, nextOwner.address);
    expect(await ticket.totalLiability()).eq(0);
    expect(await ethers.provider.getBalance(address)).eq(price);
  });

  it('reconciles every event and aggregate ETH after seeded purchase, cancellation and payout sequences', async () => {
    for (const seed of [17, 733, 20261202]) {
      const { ticket, buyer, nextOwner, saleStart, eventEnd, buy } = await loadFixture(events);
      let state = seed >>> 0;
      function next(max: number) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return state % max;
      }
      async function reconcile() {
        let liability = 0n;
        for (const id of [1, 2, 3]) {
          const row = await ticket.getEventFinancials(id);
          expect(row.escrow + row.refunded + row.withdrawable + row.withdrawn, `seed ${seed}, event ${id}`).eq(row.gross);
          expect(row.refundLiability <= row.escrow).eq(true);
          liability += row.escrow + row.withdrawable;
        }
        expect(await ticket.totalLiability()).eq(liability);
        expect(await ethers.provider.getBalance(await ticket.getAddress())).eq(liability);
      }
      await time.increaseTo(saleStart);
      for (let i = 0; i < 12; i++) {
        await buy(1 + next(3));
        await reconcile();
      }
      const cancelled = 1 + next(3);
      await ticket.cancelEvent(cancelled);
      await reconcile();
      for (let token = 1; token <= 12; token++) {
        if (await ticket.getTicketEvent(token) !== BigInt(cancelled)) continue;
        await ticket.connect(buyer).claimRefund(token, nextOwner.address);
        await reconcile();
      }
      await time.increaseTo(eventEnd + 1);
      for (const id of [1, 2, 3].filter(id => id !== cancelled)) {
        await ticket.finalizeEvent(id);
        await reconcile();
        if ((await ticket.getEventFinancials(id)).withdrawable > 0n) await ticket.withdrawEventRevenue(id, nextOwner.address);
        await reconcile();
      }
      expect(await ticket.totalLiability()).eq(0);
    }
  });
});
