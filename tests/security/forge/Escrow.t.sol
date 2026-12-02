// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketNFTV2} from "../../../packages/contracts/contracts/EventTicketNFTV2.sol";

interface Vm {
    function deal(address account, uint256 newBalance) external;
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
}

contract EscrowActor {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    EventTicketNFTV2 private immutable _ticket;
    uint256[3] public paid;
    uint256[3] public refunded;
    uint256[3] public withdrawn;

    function buyer(uint256 seed) public pure returns (address) { return address(uint160(0xB001 + seed % 3)); }

    constructor(uint256 price) {
        _ticket = new EventTicketNFTV2(address(this));
        for (uint256 id = 1; id <= 2; ++id) {
            _ticket.createEvent(price * id, 48, block.timestamp, block.timestamp + 1200,
                block.timestamp + 7200, block.timestamp + 7800, "ipfs://fixture");
        }
    }

    receive() external payable {}

    function ticket() external view returns (EventTicketNFTV2) { return _ticket; }

    function purchase(uint256 eventSeed, uint256 quantitySeed, uint256 buyerSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventLifecycle(id) != EventTicketNFTV2.Lifecycle.SaleOpen) return;
        EventTicketNFTV2.TicketEvent memory e = _ticket.getEventDetails(id);
        uint256 quantity = 1 + quantitySeed % 10;
        if (e.sold + quantity > e.maxSupply) quantity = e.maxSupply - e.sold;
        uint256 cost = e.price * quantity;
        address account = buyer(buyerSeed);
        vm.deal(account, cost);
        vm.prank(account);
        _ticket.buyTicket{value: cost}(id, quantity);
        paid[id] += cost;
    }

    function cancel(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventFinancials(id).cancellationAvailable) _ticket.cancelEvent(id);
    }

    function refund(uint256 tokenSeed, uint256 buyerSeed) external {
        address account = buyer(buyerSeed);
        uint256 owned = _ticket.balanceOf(account);
        if (owned == 0) return;
        uint256 id = _ticket.tokenOfOwnerByIndex(account, tokenSeed % owned);
        (, uint256 amount, bool claimable,) = _ticket.getRefundStatus(id);
        if (!claimable) return;
        uint256 eventId = _ticket.getTicketEvent(id);
        uint256 balance = account.balance;
        vm.prank(account);
        _ticket.claimRefund(id, payable(account));
        require(account.balance == balance + amount, "buyer payout");
        refunded[eventId] += amount;
    }

    function transfer(uint256 tokenSeed, uint256 buyerSeed) external {
        address account = buyer(buyerSeed);
        uint256 owned = _ticket.balanceOf(account);
        if (owned == 0) return;
        uint256 id = _ticket.tokenOfOwnerByIndex(account, tokenSeed % owned);
        uint256 eventId = _ticket.getTicketEvent(id);
        if (_ticket.getEventLifecycle(eventId) == EventTicketNFTV2.Lifecycle.Cancelled) return;
        address recipient = buyer(buyerSeed % 3 + 1);
        uint256 nonce = _ticket.ticketNonces(id);
        vm.prank(account);
        _ticket.transferFrom(account, recipient, id);
        require(_ticket.ownerOf(id) == recipient && _ticket.ticketNonces(id) == nonce + 1, "transfer ownership and nonce");
    }

    function advance(uint256 secondsSeed) external { vm.warp(block.timestamp + 1 + secondsSeed % 800); }

    function finalize(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventLifecycle(id) == EventTicketNFTV2.Lifecycle.Completed && !_ticket.getEventFinancials(id).finalized) _ticket.finalizeEvent(id);
    }

    function withdraw(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        uint256 amount = _ticket.getEventFinancials(id).withdrawable;
        if (amount == 0) return;
        uint256 balance = address(this).balance;
        _ticket.withdrawEventRevenue(id, payable(address(this)));
        require(address(this).balance == balance + amount, "organizer payout");
        withdrawn[id] += amount;
    }

}

contract EscrowInvariantTest {
    EscrowActor private _actor;
    address[] private _targets;

    function setUp() public {
        _actor = new EscrowActor(0.01 ether);
        _targets.push(address(_actor));
    }

    function targetContracts() external view returns (address[] memory) { return _targets; }

    function invariant_aggregateLiabilityMatchesIsolatedEventBalances() public view {
        EventTicketNFTV2 ticket = _actor.ticket();
        uint256 expected;
        for (uint256 id = 1; id <= 2; ++id) {
            EventTicketNFTV2.EventFinancials memory f = ticket.getEventFinancials(id);
            EventTicketNFTV2.TicketEvent memory e = ticket.getEventDetails(id);
            require(e.sold <= e.maxSupply && e.sold * e.price == f.gross, "sales reconciliation");
            require(f.gross == _actor.paid(id) && f.refunded == _actor.refunded(id) && f.withdrawn == _actor.withdrawn(id), "actor ledger");
            require(f.gross == f.escrow + f.refunded + f.withdrawable + f.withdrawn, "event reconciliation");
            require(f.refundLiability <= f.escrow, "refund coverage");
            expected += f.escrow + f.withdrawable;
        }
        require(ticket.totalLiability() == expected, "aggregate reconciliation");
        require(address(ticket).balance == expected, "balance coverage");
    }

    function testFuzz_ClaimReturnsTheOriginalPrice(uint96 priceSeed, uint8 quantitySeed) public {
        uint256 price = uint256(priceSeed) % 1 ether;
        EscrowActor actor = new EscrowActor(price);
        uint256 quantity = 1 + uint256(quantitySeed) % 10;
        actor.purchase(0, quantity - 1, 0);
        actor.cancel(0);
        actor.refund(0, 0);
        EventTicketNFTV2 ticket = actor.ticket();
        EventTicketNFTV2.EventFinancials memory f = ticket.getEventFinancials(1);
        require(f.refunded == price, "original price");
        require(f.refundLiability == price * (quantity - 1), "remaining coverage");
        require(ticket.totalLiability() == f.refundLiability, "aggregate coverage");
    }
}
