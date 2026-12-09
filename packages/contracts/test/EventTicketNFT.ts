import { expect } from 'chai';
import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-chai-matchers';
import type {} from '@nomicfoundation/hardhat-ethers';
import type {} from '../types/hardhat.js';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { checkinTypes, proofDomain } from '../../shared/src/index.js';

const { ethers } = hre;

async function fixture() {
  const accounts = await ethers.getSigners();
  const admin = accounts[0]!, buyer = accounts[1]!, staff = accounts[2]!, stranger = accounts[3]!, other = accounts[4]!;
  const c = await ethers.deployContract('EventTicketNFT', [admin.address]);
  const now = await time.latest();
  const price = ethers.parseEther('0.01');
  await c.createEvent(price, 5, now - 10, now + 300, now + 600, now + 7200, 'https://example.test/event/1');
  await c.setCheckinStaff(1, staff.address, true);
  const domain = proofDomain(31337, await c.getAddress());
  async function buy(quantity = 1) { await c.connect(buyer).buyTicket(1, quantity, { value: price * BigInt(quantity) }); }
  async function proof(signer = buyer, tokenId = 1, eventId = 1, nonce = 0, deadline?: number) {
    const message = { tokenId, eventId, nonce, deadline: deadline ?? (await time.latest()) + 90 };
    return { ...message, signature: await signer.signTypedData(domain, checkinTypes, message) };
  }
  async function check(p: Awaited<ReturnType<typeof proof>>, signer = staff) {
    return c.connect(signer).checkInWithProof(p.tokenId, p.eventId, p.nonce, p.deadline, p.signature);
  }
  return { c, admin, buyer, staff, stranger, other, now, price, buy, proof, check, domain };
}

describe('EventTicketNFT — real EVM admission and payments', () => {
  it('advertises ERC165, ERC721, metadata and enumeration interfaces', async () => {
    const { c } = await loadFixture(fixture);
    for (const id of ['0x01ffc9a7', '0x80ac58cd', '0x5b5e139f', '0x780e9d63']) expect(await c.supportsInterface(id)).eq(true);
    expect(await c.supportsInterface('0xffffffff')).eq(false);
  });
  it('rejects NFT transfer and approval by an unapproved third party', async () => {
    const { c, buyer, stranger, other, buy } = await loadFixture(fixture); await buy();
    await expect(c.connect(stranger).transferFrom(buyer.address, other.address, 1)).revertedWithCustomError(c, 'ERC721InsufficientApproval');
    await expect(c.connect(stranger).approve(stranger.address, 1)).revertedWithCustomError(c, 'ERC721InvalidApprover');
    expect(await c.ownerOf(1)).eq(buyer.address); expect(await c.ticketNonces(1)).eq(0);
    await c.connect(buyer).approve(stranger.address, 1);
    await c.connect(stranger).transferFrom(buyer.address, other.address, 1);
    expect(await c.ownerOf(1)).eq(other.address); expect(await c.ticketNonces(1)).eq(1);
  });
  it('keeps revenue isolated between organizers and events', async () => {
    const { c, stranger, buyer, other, now, price, buy } = await loadFixture(fixture); await buy();
    await c.grantRole(await c.ORGANIZER_ROLE(), stranger.address);
    await c.connect(stranger).createEvent(price * 2n, 5, now - 1, now + 300, now + 600, now + 7200, 'event-2');
    await c.connect(buyer).buyTicket(2, 1, { value: price * 2n });
    await expect(c.withdrawEventRevenue(2, other.address)).revertedWithCustomError(c, 'NotEventOrganizer');
    await c.connect(stranger).withdrawEventRevenue(2, stranger.address);
    expect((await c.getEventDetails(1)).withdrawable).eq(price);
    expect((await c.getEventDetails(2)).withdrawable).eq(0);
  });
  it('blocks reentrancy from the event organizer while withdrawing revenue', async () => {
    const { c, buyer, price } = await loadFixture(fixture);
    const attacker = await ethers.deployContract('ReentrantRevenueOrganizer');
    await c.grantRole(await c.ORGANIZER_ROLE(), await attacker.getAddress());
    await attacker.create(await c.getAddress(), price);
    await c.connect(buyer).buyTicket(2, 1, { value: price });
    await attacker.withdraw();
    expect(await attacker.attempted()).eq(true); expect(await attacker.reentered()).eq(false);
    expect((await c.getEventDetails(2)).withdrawable).eq(0);
    expect(await ethers.provider.getBalance(await attacker.getAddress())).eq(price);
  });
  it('authorized organizer creates an event with validated schedule', async () => {
    const { c, admin } = await loadFixture(fixture);
    const e = await c.getEventDetails(1);
    expect(e.organizer).eq(admin.address); expect(e.maxSupply).eq(5); expect(e.active).eq(true);
  });
  it('rejects event creation by an unauthorized wallet', async () => {
    const { c, stranger, now } = await loadFixture(fixture);
    await expect(c.connect(stranger).createEvent(1, 1, now, now + 20, now + 30, now + 40, 'uri')).revertedWithCustomError(c, 'AccessControlUnauthorizedAccount');
  });
  it('rejects invalid event date ordering and zero supply', async () => {
    const { c, now } = await loadFixture(fixture);
    await expect(c.createEvent(1, 1, now + 20, now + 10, now + 30, now + 40, 'uri')).revertedWithCustomError(c, 'InvalidSchedule');
    await expect(c.createEvent(1, 0, now, now + 20, now + 30, now + 40, 'uri')).revertedWithCustomError(c, 'InvalidEventData');
  });
  it('mints the exact quantity to the buyer and exposes ownership/URI', async () => {
    const { c, buyer, buy } = await loadFixture(fixture); await buy(2);
    expect(await c.ownerOf(1)).eq(buyer.address); expect(await c.ownerOf(2)).eq(buyer.address);
    expect(await c.balanceOf(buyer.address)).eq(2); expect(await c.totalSupply()).eq(2);
    expect(await c.tokenURI(1)).eq('https://example.test/event/1'); expect(await c.getTicketEvent(1)).eq(1);
  });
  it('rejects underpayment and overpayment atomically', async () => {
    const { c, buyer, price } = await loadFixture(fixture);
    await expect(c.connect(buyer).buyTicket(1, 1, { value: price - 1n })).revertedWithCustomError(c, 'IncorrectPayment');
    await expect(c.connect(buyer).buyTicket(1, 1, { value: price + 1n })).revertedWithCustomError(c, 'IncorrectPayment');
    expect(await c.totalSupply()).eq(0); expect((await c.getEventDetails(1)).sold).eq(0);
  });
  it('rejects overselling', async () => {
    const { c, buyer, buy, price } = await loadFixture(fixture); await buy(5);
    await expect(c.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(c, 'SoldOut');
  });
  it('rejects zero or unbounded batch quantities', async () => {
    const { c, buyer } = await loadFixture(fixture);
    await expect(c.connect(buyer).buyTicket(1, 0)).revertedWithCustomError(c, 'InvalidQuantity');
    await expect(c.connect(buyer).buyTicket(1, 11)).revertedWithCustomError(c, 'InvalidQuantity');
  });
  it('rejects purchase before sale starts', async () => {
    const { c, buyer, now } = await loadFixture(fixture);
    await c.createEvent(0, 5, now + 100, now + 200, now + 300, now + 400, 'uri');
    await expect(c.connect(buyer).buyTicket(2, 1)).revertedWithCustomError(c, 'SaleClosed');
  });
  it('rejects purchase after sale ends', async () => {
    const { c, buyer, price, now } = await loadFixture(fixture); await time.increaseTo(now + 300);
    await expect(c.connect(buyer).buyTicket(1, 1, { value: price })).revertedWithCustomError(c, 'SaleClosed');
  });
  it('only the corresponding organizer can pause sales or assign staff', async () => {
    const { c, stranger, staff } = await loadFixture(fixture);
    await c.grantRole(await c.ORGANIZER_ROLE(), stranger.address);
    await expect(c.connect(stranger).updateEventStatus(1, false)).revertedWithCustomError(c, 'NotEventOrganizer');
    await expect(c.connect(stranger).setCheckinStaff(1, staff.address, true)).revertedWithCustomError(c, 'NotEventOrganizer');
    await c.updateEventStatus(1, false);
    await expect(c.buyTicket(1, 1)).revertedWithCustomError(c, 'SaleClosed');
  });
  it('checks in a valid signed proof and increments nonce', async () => {
    const { c, buy, proof, check, staff, buyer } = await loadFixture(fixture); await buy();
    const p = await proof();
    await expect(check(p)).emit(c, 'TicketCheckedIn').withArgs(1, 1, staff.address, buyer.address, 0);
    expect(await c.isTicketUsed(1)).eq(true); expect(await c.ticketNonces(1)).eq(1);
  });
  it('rejects a second check-in with the same ticket', async () => {
    const { c, buy, proof, check } = await loadFixture(fixture); await buy(); const p = await proof(); await check(p);
    await expect(check(p)).revertedWithCustomError(c, 'TicketAlreadyUsed');
  });
  it('rejects a forged owner signature', async () => {
    const { c, buy, proof, check, stranger } = await loadFixture(fixture); await buy();
    await expect(check(await proof(stranger))).revertedWithCustomError(c, 'InvalidSignature');
  });
  it('rejects an expired QR', async () => {
    const { c, buy, proof, check } = await loadFixture(fixture); await buy(); const p = await proof(); await time.increaseTo(p.deadline + 1);
    await expect(check(p)).revertedWithCustomError(c, 'ProofExpired');
  });
  it('rejects proofs with excessive lifetime', async () => {
    const { c, buy, proof, check, buyer } = await loadFixture(fixture); await buy();
    await expect(check(await proof(buyer, 1, 1, 0, await time.latest() + 1000))).revertedWithCustomError(c, 'ProofTooLong');
  });
  it('rejects an old nonce after owner invalidates a proof', async () => {
    const { c, buyer, buy, proof, check } = await loadFixture(fixture); await buy(); const p = await proof();
    await c.connect(buyer).invalidateProof(1);
    await expect(check(p)).revertedWithCustomError(c, 'InvalidNonce');
  });
  it('rejects unauthorized staff and revoked staff', async () => {
    const { c, buy, proof, check, stranger, staff } = await loadFixture(fixture); await buy(); const p = await proof();
    await expect(check(p, stranger)).revertedWithCustomError(c, 'UnauthorizedStaff');
    await c.setCheckinStaff(1, staff.address, false);
    await expect(check(p)).revertedWithCustomError(c, 'UnauthorizedStaff');
  });
  it('rejects old-owner proof after transfer, including transfer back', async () => {
    const { c, buy, proof, check, buyer, other } = await loadFixture(fixture); await buy(); const p = await proof();
    await c.connect(buyer).transferFrom(buyer.address, other.address, 1);
    await expect(check(p)).revertedWithCustomError(c, 'InvalidNonce');
    await c.connect(other).transferFrom(other.address, buyer.address, 1);
    await expect(check(p)).revertedWithCustomError(c, 'InvalidNonce');
    await check(await proof(buyer, 1, 1, 2)); expect(await c.isTicketUsed(1)).eq(true);
  });
  it('rejects an old-owner signature using a current nonce', async () => {
    const { c, buy, proof, check, buyer, other } = await loadFixture(fixture); await buy();
    await c.connect(buyer).transferFrom(buyer.address, other.address, 1);
    await expect(check(await proof(buyer, 1, 1, 1))).revertedWithCustomError(c, 'InvalidSignature');
  });
  it('rejects a proof for the wrong event and a nonexistent token', async () => {
    const { c, buy, proof, check, buyer, now } = await loadFixture(fixture); await buy();
    await c.createEvent(0, 5, now - 1, now + 300, now + 600, now + 7200, 'uri2');
    await expect(check(await proof(buyer, 1, 2))).revertedWithCustomError(c, 'WrongEvent');
    await expect(check(await proof(buyer, 99))).revertedWithCustomError(c, 'ERC721NonexistentToken');
  });
  it('binds signatures to chainId and contract address', async () => {
    const { c, buy, proof, check, buyer, domain, other } = await loadFixture(fixture); await buy(); const p = await proof();
    const { signature: _signature, ...message } = p;
    for (const d of [{ ...domain, chainId: 1 }, { ...domain, verifyingContract: other.address }]) {
      await expect(check({ ...p, signature: await buyer.signTypedData(d, checkinTypes, message) })).revertedWithCustomError(c, 'InvalidSignature');
    }
  });
  it('rejects check-in outside the admission window', async () => {
    const { c, buy, proof, check, now } = await loadFixture(fixture); await buy(); await time.increaseTo(now + 7201);
    await expect(check(await proof())).revertedWithCustomError(c, 'OutsideCheckinWindow');
  });
  it('allows only one of two competing admission transactions', async () => {
    const { c, buy, proof, admin, staff } = await loadFixture(fixture); await buy(); const p = await proof();
    const results = await Promise.allSettled([admin, staff].map(s => c.connect(s).checkInWithProof(p.tokenId, p.eventId, p.nonce, p.deadline, p.signature, { gasLimit: 300000 }).then(tx => tx.wait())));
    expect(results.filter(r => r.status === 'fulfilled')).length(1); expect(await c.isTicketUsed(1)).eq(true);
  });
  it('locks used tickets against transfer', async () => {
    const { c, buy, proof, check, buyer, other } = await loadFixture(fixture); await buy(); await check(await proof());
    await expect(c.connect(buyer).transferFrom(buyer.address, other.address, 1)).revertedWithCustomError(c, 'UsedTicketLocked');
  });
  it('rejects unauthorized revenue withdrawal', async () => {
    const { c, buy, stranger } = await loadFixture(fixture); await buy();
    await expect(c.connect(stranger).withdrawEventRevenue(1, stranger.address)).revertedWithCustomError(c, 'NotEventOrganizer');
  });
  it('withdraws once without changing cumulative revenue', async () => {
    const { c, buy, admin, price, other } = await loadFixture(fixture); await buy(2);
    const before = await ethers.provider.getBalance(other.address);
    await c.withdrawEventRevenue(1, other.address);
    expect(await ethers.provider.getBalance(other.address) - before).eq(price * 2n);
    expect((await c.getEventDetails(1)).withdrawable).eq(0); expect((await c.getEventDetails(1)).revenue).eq(price * 2n);
    await expect(c.withdrawEventRevenue(1, admin.address)).revertedWithCustomError(c, 'NothingToWithdraw');
  });
  it('restores revenue balance if the recipient rejects ETH', async () => {
    const { c, buy, price } = await loadFixture(fixture); await buy(); const rejector = await ethers.deployContract('RejectingReceiver');
    await expect(c.withdrawEventRevenue(1, await rejector.getAddress())).revertedWithCustomError(c, 'WithdrawalFailed');
    expect((await c.getEventDetails(1)).withdrawable).eq(price);
  });
  it('blocks reentrancy through the ERC721 receiver callback', async () => {
    const { c, price } = await loadFixture(fixture); const attacker = await ethers.deployContract('ReentrantBuyer');
    await attacker.attack(await c.getAddress(), 1, { value: price * 2n });
    expect(await attacker.attempted()).eq(true); expect(await attacker.reentered()).eq(false);
    expect((await c.getEventDetails(1)).sold).eq(1); expect((await c.getEventDetails(1)).withdrawable).eq(price);
  });
});
