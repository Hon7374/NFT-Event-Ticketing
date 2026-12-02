// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketNFTV2} from "../../../packages/contracts/contracts/EventTicketNFTV2.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

interface Vm {
    function deal(address account, uint256 newBalance) external;
    function warp(uint256 timestamp) external;
}

contract EscrowActor is IERC721Receiver {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    EventTicketNFTV2 private immutable _ticket;

    constructor(uint256 price) {
        _ticket = new EventTicketNFTV2(address(this));
        for (uint256 id = 1; id <= 2; ++id) {
            _ticket.createEvent(price * id, 48, block.timestamp, block.timestamp + 1200,
                block.timestamp + 7200, block.timestamp + 7800, "ipfs://fixture");
        }
    }

    receive() external payable {}

    function ticket() external view returns (EventTicketNFTV2) { return _ticket; }

    function purchase(uint256 eventSeed, uint256 quantitySeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventLifecycle(id) != EventTicketNFTV2.Lifecycle.SaleOpen) return;
        EventTicketNFTV2.TicketEvent memory e = _ticket.getEventDetails(id);
        uint256 quantity = 1 + quantitySeed % 10;
        if (e.sold + quantity > e.maxSupply) quantity = e.maxSupply - e.sold;
        uint256 cost = e.price * quantity;
        vm.deal(address(this), cost);
        _ticket.buyTicket{value: cost}(id, quantity);
    }

    function cancel(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventFinancials(id).cancellationAvailable) _ticket.cancelEvent(id);
    }

    function refund(uint256 tokenSeed) external {
        uint256 owned = _ticket.balanceOf(address(this));
        if (owned == 0) return;
        uint256 id = _ticket.tokenOfOwnerByIndex(address(this), tokenSeed % owned);
        (,, bool claimable,) = _ticket.getRefundStatus(id);
        if (claimable) _ticket.claimRefund(id, payable(address(this)));
    }

    function advance(uint256 secondsSeed) external { vm.warp(block.timestamp + 1 + secondsSeed % 800); }

    function finalize(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventLifecycle(id) == EventTicketNFTV2.Lifecycle.Completed && !_ticket.getEventFinancials(id).finalized) _ticket.finalizeEvent(id);
    }

    function withdraw(uint256 eventSeed) external {
        uint256 id = 1 + eventSeed % 2;
        if (_ticket.getEventFinancials(id).withdrawable != 0) _ticket.withdrawEventRevenue(id, payable(address(this)));
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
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
        actor.purchase(0, quantity - 1);
        actor.cancel(0);
        actor.refund(0);
        EventTicketNFTV2 ticket = actor.ticket();
        EventTicketNFTV2.EventFinancials memory f = ticket.getEventFinancials(1);
        require(f.refunded == price, "original price");
        require(f.refundLiability == price * (quantity - 1), "remaining coverage");
        require(ticket.totalLiability() == f.refundLiability, "aggregate coverage");
    }
}
