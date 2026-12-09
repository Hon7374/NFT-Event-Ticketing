import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '../types/hardhat.js';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { checkinTypes, proofDomain } from '../../shared/src/index.js';

const { ethers } = hre;
const price = 101n;

async function fixture() {
  const [organizer, buyer, other, staff] = await ethers.getSigners();
  const ticket = await ethers.deployContract('EventTicketNFTV3', [organizer!.address]);
  const saleStart = await time.latest() + 20;
  const saleEnd = saleStart + 600, eventStart = saleEnd + 7200, eventEnd = eventStart + 600;
  for (const uri of ['fixture:one', 'fixture:two']) {
    await ticket.createEvent(price, 5, 3, saleStart, saleEnd, eventStart, eventEnd, uri);
  }
  await ticket.setCheckinStaff(1, staff!.address, true);
  await time.increaseTo(saleStart);
  return { ticket, organizer: organizer!, buyer: buyer!, other: other!, staff: staff!, saleStart, saleEnd, eventStart, eventEnd };
}

describe('EventTicketNFTV3 wallet limits and escrow', () => {
  it('bounds the configured limit and validates batch and payment', async () => {
    const { ticket, buyer, saleStart, saleEnd, eventStart, eventEnd } = await loadFixture(fixture);
    for (const limit of [0, 6]) {
      await expect(ticket.createEvent(price, 5, limit, saleStart, saleEnd, eventStart, eventEnd, 'fixture:invalid'))
        .revertedWithCustomError(ticket, 'InvalidEventData');
    }
    await expect(ticket.connect(buyer).buyTicket(1, 4, { value: price * 4n })).revertedWithCustomError(ticket, 'WalletPurchaseLimitExceeded');
    await expect(ticket.connect(buyer).buyTicket(1, 3, { value: price * 3n - 1n })).revertedWithCustomError(ticket, 'IncorrectPayment');
    await ticket.connect(buyer).buyTicket(1, 3, { value: price * 3n });
    expect(await ticket.purchasedBy(1, buyer.address)).eq(3);
  });

  it('counts purchases cumulatively across batches without charging transfers or other events', async () => {
    const { ticket, buyer, other } = await loadFixture(fixture);
    await ticket.connect(buyer).buyTicket(1, 2, { value: price * 2n });
    await ticket.connect(buyer).transferFrom(buyer.address, other.address, 1);
    await ticket.connect(buyer).buyTicket(1, 1, { value: price });
    await expect(ticket.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'WalletPurchaseLimitExceeded');
    await ticket.connect(other).buyTicket(1, 2, { value: price * 2n });
    await expect(ticket.connect(other).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'SoldOut');
    await ticket.connect(buyer).buyTicket(2, 3, { value: price * 3n });
    expect(await ticket.purchasedBy(1, buyer.address)).eq(3);
    expect(await ticket.purchasedBy(1, other.address)).eq(2);
    expect(await ticket.purchasedBy(2, buyer.address)).eq(3);
    expect(await ticket.totalLiability()).eq(8n * price);
  });

  it('keeps the count and accounting consistent under concurrent purchase attempts', async () => {
    const { ticket, buyer, other } = await loadFixture(fixture);
    const purchase = (who: typeof buyer, count: number) => ticket.connect(who).buyTicket(1, count, { value: price * BigInt(count), gasLimit: 1_500_000 });
    const first = await Promise.allSettled([purchase(buyer, 2), purchase(buyer, 2)]);
    expect(first.filter(result => result.status === 'fulfilled')).length(1);
    expect(await ticket.purchasedBy(1, buyer.address)).eq(2);
    await purchase(other, 2);
    const final = await Promise.allSettled([purchase(buyer, 1), purchase(other, 1)]);
    expect(final.filter(result => result.status === 'fulfilled')).length(1);
    const [event, a, b] = await Promise.all([ticket.getEventDetails(1), ticket.purchasedBy(1, buyer.address), ticket.purchasedBy(1, other.address)]);
    expect(event.sold).eq(5);
    expect(event.revenue).eq(5n * price);
    expect(a + b).eq(5);
    expect(await ticket.totalSupply()).eq(5);
    expect(await ticket.totalLiability()).eq(5n * price);
  });

  it('reverts a rejected batch callback without changing buyer count or token IDs', async () => {
    const { ticket } = await loadFixture(fixture);
    const receiver = await ethers.deployContract('V3ReceiverFixture', [await ticket.getAddress()]);
    const owner = await receiver.getAddress();
    await expect(receiver.buy(1, 3, 2, { value: 3n * price })).revertedWithCustomError(ticket, 'ERC721InvalidReceiver');
    expect(await receiver.callbacks()).eq(0);
    expect(await ticket.purchasedBy(1, owner)).eq(0);
    expect(await ticket.totalLiability()).eq(0);
    expect((await ticket.getEventDetails(1)).sold).eq(0);
    await receiver.buy(1, 3, 0, { value: 3n * price });
    expect(await receiver.callbacks()).eq(3);
    expect(await ticket.ownerOf(1)).eq(owner);
    expect(await ticket.ownerOf(3)).eq(owner);
  });

  it('retains nonce, check-in, cancellation and settlement behavior', async () => {
    const { ticket, buyer, other, organizer, staff, eventStart, eventEnd } = await loadFixture(fixture);
    await ticket.connect(buyer).buyTicket(1, 1, { value: price });
    await ticket.connect(buyer).buyTicket(2, 1, { value: price });
    await ticket.connect(buyer).transferFrom(buyer.address, other.address, 1);
    expect(await ticket.ticketNonces(1)).eq(1);
    await expect(ticket.connect(other).cancelEvent(2)).revertedWithCustomError(ticket, 'NotEventOrganizer');
    await ticket.cancelEvent(2);
    await ticket.connect(buyer).claimRefund(2, buyer.address);
    expect(await ticket.purchasedBy(2, buyer.address)).eq(1);
    await expect(ticket.connect(buyer).buyTicket(2, 1, { value: price })).revertedWithCustomError(ticket, 'EventIsCancelled');
    await time.increaseTo(eventStart);
    const proof = { tokenId: '1', eventId: '1', nonce: '1', deadline: String(eventStart + 60) };
    const signature = await other.signTypedData(proofDomain(31337, await ticket.getAddress()), checkinTypes, proof);
    await ticket.connect(staff).checkInWithProof(1, 1, 1, proof.deadline, signature);
    expect(await ticket.isTicketUsed(1)).eq(true);
    expect(await ticket.ticketNonces(1)).eq(2);
    await time.increaseTo(eventEnd + 1);
    await ticket.finalizeEvent(1);
    await expect(ticket.connect(other).buyTicket(1, 1, { value: price })).revertedWithCustomError(ticket, 'SaleClosed');
    await ticket.withdrawEventRevenue(1, organizer.address);
    expect(await ticket.totalLiability()).eq(0);
    expect(await ethers.provider.getBalance(await ticket.getAddress())).eq(0);
  });

  it('reconciles V3 escrow after 96 seeded purchase attempts, refunds and settlements', async () => {
    const { ticket, buyer, other, organizer, saleStart, saleEnd, eventStart, eventEnd } = await loadFixture(fixture);
    const count = 8;
    for (let id = 3; id <= count; id++) {
      await ticket.createEvent(price, 5, 3, saleStart, saleEnd, eventStart, eventEnd, `fixture:seed-${id}`);
    }
    const actors = [buyer, other, organizer] as const;
    const orders = Array.from({ length: count }, () => ({ sold: 0, bought: [0, 0, 0], tokens: [] as { id: number; actor: number }[] }));
    let seed = 0x62a01n, liability = 0n, token = 1;
    function draw(mod: number) {
      seed = (1664525n * seed + 1013904223n) & 0xffffffffn;
      return Number((seed >> 8n) % BigInt(mod));
    }
    for (let i = 0; i < 96; i++) {
      const id = draw(count) + 1, actor = draw(3), quantity = draw(3) + 1;
      const row = orders[id - 1]!, who = actors[actor]!;
      const purchased = row.bought[actor]!;
      const tx = ticket.connect(who).buyTicket(id, quantity, { value: price * BigInt(quantity) });
      if (purchased + quantity > 3) await expect(tx).revertedWithCustomError(ticket, 'WalletPurchaseLimitExceeded');
      else if (row.sold + quantity > 5) await expect(tx).revertedWithCustomError(ticket, 'SoldOut');
      else {
        await tx;
        row.bought[actor] = purchased + quantity;
        row.sold += quantity;
        liability += price * BigInt(quantity);
        for (let n = 0; n < quantity; n++) row.tokens.push({ id: token++, actor });
      }
      expect(await ticket.purchasedBy(id, who.address)).eq(row.bought[actor]!);
      expect((await ticket.getEventDetails(id)).sold).eq(row.sold);
      expect(await ticket.totalLiability()).eq(liability);
    }
    for (let id = 1; id <= count; id += 2) {
      await ticket.cancelEvent(id);
      for (const item of orders[id - 1]!.tokens) {
        const who = actors[item.actor]!;
        expect(await ticket.ownerOf(item.id)).eq(who.address);
        await ticket.connect(who).claimRefund(item.id, who.address);
        liability -= price;
        expect(await ticket.totalLiability()).eq(liability);
      }
    }
    await time.increaseTo(eventEnd + 1);
    for (let id = 2; id <= count; id += 2) {
      await ticket.finalizeEvent(id);
      const proceeds = BigInt(orders[id - 1]!.sold) * price;
      if (proceeds > 0n) await ticket.withdrawEventRevenue(id, organizer.address);
      liability -= proceeds;
      expect(await ticket.totalLiability()).eq(liability);
    }
    expect(liability).eq(0);
    expect(await ethers.provider.getBalance(await ticket.getAddress())).eq(0);
  });
});
