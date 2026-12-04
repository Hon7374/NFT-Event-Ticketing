// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketNFTV4} from "../../../packages/contracts/contracts/EventTicketNFTV4.sol";
import {EventTicketDisputeCore} from "../../../packages/contracts/contracts/prototype/EventTicketDisputePrototype.sol";

interface GovernanceVm {
    function assume(bool) external pure;
    function deal(address, uint256) external;
    function prank(address) external;
    function warp(uint256) external;
}

/// @dev Deterministic court caller for accounting exploration. Quorum is verified against Safe in the Hardhat suite.
contract AccountingCourt {
    function getThreshold() external pure returns (uint256) { return 2; }
    function isOwner(address) external pure returns (bool) { return false; }
    function getOwners() external pure returns (address[] memory owners_) {
        owners_ = new address[](3);
        owners_[0] = address(11);
        owners_[1] = address(12);
        owners_[2] = address(13);
    }
    function getModulesPaginated(address, uint256) external pure returns (address[] memory, address) {
        return (new address[](0), address(1));
    }
    function resolve(EventTicketNFTV4 ticket, uint256 eventId, uint256 bps) external {
        ticket.resolveDispute(eventId, bps, keccak256(abi.encode(eventId, bps)));
    }
}

contract GovernanceV4AccountingTest {
    GovernanceVm private constant vm = GovernanceVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant buyer = address(0xB001);
    uint256 private constant EVENT_END = 109000;
    AccountingCourt private court;
    EventTicketNFTV4 private ticket;

    function setUp() public {
        vm.warp(100000);
        court = new AccountingCourt();
        ticket = new EventTicketNFTV4(address(this), address(court));
    }

    receive() external payable {}

    function testFuzz_reserveCannotBeWithdrawn(uint96 price, uint16 rate, uint8 quantity) public {
        verifyReserve(uint256(price) + 1, uint256(rate) % 10001, 1 + uint256(quantity) % 10);
    }

    function check_oneEntitlementIsBacked(uint16 rate) public {
        vm.assume(rate <= 10000);
        verifyReserve(101, rate, 1);
    }

    function check_policyBoundaryReserves(uint8 mode) public {
        vm.assume(mode < 3);
        uint256 rate = mode == 0 ? 0 : mode == 1 ? 3333 : 10000;
        verifyReserve(101, rate, 1);
    }

    function verifyReserve(uint256 price, uint256 rate, uint256 quantity) private {
        ticket.createEvent(price, 10, 10, 99000, 101000, 108000, EVENT_END, "fixture-1");
        ticket.createEvent(1 ether, 10, 10, 99000, 101000, 108000, EVENT_END, "fixture-2");
        uint256 gross = price * quantity;
        vm.deal(buyer, gross + 1 ether);
        vm.prank(buyer);
        ticket.buyTicket{value: gross}(1, quantity);
        vm.prank(buyer);
        ticket.buyTicket{value: 1 ether}(2, 1);
        vm.warp(EVENT_END);
        vm.prank(buyer);
        ticket.openDispute(1, 1, bytes32(uint256(1)));
        vm.warp(EVENT_END + 72 hours);
        court.resolve(ticket, 1, rate);
        uint256 refund = price * rate / 10000;
        uint256 reserve = refund * quantity;
        EventTicketDisputeCore.EventFinancials memory financial = ticket.getEventFinancials(1);
        assert(financial.refundLiability == reserve && financial.withdrawable == gross - reserve);
        if (financial.withdrawable != 0) ticket.withdrawEventRevenue(1, payable(address(this)));
        if (refund != 0) {
            vm.prank(buyer);
            ticket.claimRefund(1, payable(buyer));
        }
        assert(ticket.totalLiability() == reserve - refund + 1 ether);
        assert(address(ticket).balance == ticket.totalLiability());
        assert(ticket.getEventFinancials(2).escrow == 1 ether);
        assert(ticket.getEventFinancials(1).refunded == refund);
    }
}

contract GovernanceV4Handler {
    GovernanceVm private constant vm = GovernanceVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant PRICE = 101;
    uint256 private constant END = 109000;
    AccountingCourt private immutable court;
    EventTicketNFTV4 public immutable ticket;
    uint256[3] public gross;
    uint256[3] public refunds;
    uint256[3] public withdrawals;

    constructor() {
        court = new AccountingCourt();
        ticket = new EventTicketNFTV4(address(this), address(court));
        for (uint256 id = 1; id <= 2; ++id) {
            ticket.createEvent(PRICE, 15, 5, 99000, 101000, 108000, END, "isolated");
        }
    }

    receive() external payable {}

    function buy(uint8 eventSeed, uint8 buyerSeed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        address buyer = address(uint160(0xB001 + uint256(buyerSeed) % 3));
        if (ticket.getGovernancePhase(eventId) != EventTicketNFTV4.GovernancePhase.SaleOpen ||
            ticket.purchasedBy(eventId, buyer) == 5) return;
        vm.deal(buyer, PRICE);
        vm.prank(buyer);
        ticket.buyTicket{value: PRICE}(eventId, 1);
        gross[eventId] += PRICE;
    }

    function advance(uint8 jump) external {
        vm.warp(block.timestamp + 1 + uint256(jump) * 1200);
    }

    function cancel(uint8 eventSeed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        if (ticket.getEventFinancials(eventId).cancellationAvailable) ticket.cancelEvent(eventId);
    }

    function file(uint8 tokenSeed) external {
        uint256 sold = ticket.totalSupply();
        if (sold == 0) return;
        uint256 tokenId = 1 + uint256(tokenSeed) % sold;
        uint256 eventId = ticket.getTicketEvent(tokenId);
        if (ticket.getGovernancePhase(eventId) != EventTicketNFTV4.GovernancePhase.DisputeWindow ||
            ticket.disputeFiledByTicket(tokenId)) return;
        address owner = ticket.ownerOf(tokenId);
        vm.prank(owner);
        ticket.openDispute(eventId, tokenId, bytes32(tokenId));
    }

    function settle(uint8 eventSeed, uint16 rate) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        EventTicketNFTV4.GovernancePhase phase = ticket.getGovernancePhase(eventId);
        if (phase == EventTicketNFTV4.GovernancePhase.SettlementAvailable) ticket.finalizeEvent(eventId);
        if (phase == EventTicketNFTV4.GovernancePhase.Disputed) {
            (, uint256 deadline) = ticket.disputeDeadlines(eventId);
            if (block.timestamp >= deadline) ticket.resolveTimedOutDispute(eventId);
            else court.resolve(ticket, eventId, uint256(rate) % 10001);
        }
    }

    function payout(uint8 tokenSeed) external {
        uint256 sold = ticket.totalSupply();
        if (sold == 0) return;
        uint256 tokenId = 1 + uint256(tokenSeed) % sold;
        (address owner, uint256 amount, bool claimable,) = ticket.getRefundStatus(tokenId);
        if (!claimable || amount == 0) return;
        uint256 eventId = ticket.getTicketEvent(tokenId);
        uint256 beforeBalance = owner.balance;
        vm.prank(owner);
        ticket.claimRefund(tokenId, payable(owner));
        assert(owner.balance == beforeBalance + amount);
        refunds[eventId] += amount;
    }

    function withdraw(uint8 eventSeed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        uint256 amount = ticket.getEventFinancials(eventId).withdrawable;
        if (amount == 0) return;
        uint256 beforeBalance = address(this).balance;
        ticket.withdrawEventRevenue(eventId, payable(address(this)));
        assert(address(this).balance == beforeBalance + amount);
        withdrawals[eventId] += amount;
    }
}

contract GovernanceV4InvariantTest {
    GovernanceVm private constant vm = GovernanceVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    GovernanceV4Handler private handler;

    function setUp() public {
        vm.warp(100000);
        handler = new GovernanceV4Handler();
    }

    function targetContracts() external view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    function invariant_eventScopesConserveLiability() public view {
        EventTicketNFTV4 ticket = handler.ticket();
        uint256 sum;
        for (uint256 id = 1; id <= 2; ++id) {
            EventTicketDisputeCore.EventFinancials memory row = ticket.getEventFinancials(id);
            assert(row.gross == handler.gross(id) && row.refunded == handler.refunds(id) && row.withdrawn == handler.withdrawals(id));
            assert(row.gross == row.escrow + row.withdrawable + row.refunded + row.withdrawn);
            assert(row.refundLiability <= row.escrow);
            sum += row.escrow + row.withdrawable;
        }
        assert(sum == ticket.totalLiability() && sum == address(ticket).balance);
    }
}
