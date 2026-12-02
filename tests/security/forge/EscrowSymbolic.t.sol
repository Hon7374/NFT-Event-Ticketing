// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketNFTV2} from "../../../packages/contracts/contracts/EventTicketNFTV2.sol";

interface SymbolicVm {
    function assume(bool condition) external pure;
    function deal(address account, uint256 balance) external;
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
}

contract EscrowSymbolicTest {
    SymbolicVm private constant vm = SymbolicVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant buyer = address(0xB001);
    EventTicketNFTV2 private ticket;

    function setUp() public {
        vm.warp(100_000);
        ticket = new EventTicketNFTV2(address(this));
    }

    function check_refundPreservesOtherEventEscrow(uint96 price, uint8 quantity) public {
        vm.assume(quantity >= 1 && quantity <= 10);
        uint256 value = uint256(price) * quantity;
        ticket.createEvent(price, 10, 99_000, 101_000, 108_000, 109_000, "event-1");
        ticket.createEvent(1 ether, 10, 99_000, 101_000, 108_000, 109_000, "event-2");
        vm.deal(buyer, value + 1 ether);
        vm.prank(buyer);
        ticket.buyTicket{value: value}(1, quantity);
        vm.prank(buyer);
        ticket.buyTicket{value: 1 ether}(2, 1);
        ticket.cancelEvent(1);
        vm.prank(buyer);
        ticket.claimRefund(1, payable(buyer));

        EventTicketNFTV2.EventFinancials memory a = ticket.getEventFinancials(1);
        EventTicketNFTV2.EventFinancials memory b = ticket.getEventFinancials(2);
        assert(a.refunded == price && a.refundLiability == value - price);
        assert(b.escrow == 1 ether && b.refunded == 0);
        assert(ticket.totalLiability() == a.escrow + b.escrow);
        assert(address(ticket).balance == ticket.totalLiability());
        assert(buyer.balance == price && ticket.ownerOf(1) == buyer && ticket.ticketNonces(1) == 1);
    }

    function check_withdrawOnlyOrganizerOnce(uint96 price) public {
        vm.assume(price > 0);
        ticket.createEvent(price, 10, 99_000, 101_000, 108_000, 109_000, "event-1");
        vm.deal(buyer, price);
        vm.prank(buyer);
        ticket.buyTicket{value: price}(1, 1);
        vm.warp(109_001);
        vm.prank(buyer);
        ticket.finalizeEvent(1);

        vm.prank(buyer);
        try ticket.withdrawEventRevenue(1, payable(buyer)) {
            assert(false);
        } catch {}
        assert(ticket.totalLiability() == price);

        uint256 initialBalance = address(this).balance;
        ticket.withdrawEventRevenue(1, payable(address(this)));
        assert(address(this).balance == initialBalance + price);
        assert(ticket.totalLiability() == 0 && address(ticket).balance == 0);

        try ticket.withdrawEventRevenue(1, payable(address(this))) {
            assert(false);
        } catch {}
        assert(ticket.getEventFinancials(1).withdrawn == price);
    }

    receive() external payable {}
}
