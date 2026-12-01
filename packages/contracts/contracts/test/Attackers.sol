// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {EventTicketNFT} from "../EventTicketNFT.sol";

contract ReentrantBuyer is IERC721Receiver {
    EventTicketNFT public ticketContract;
    uint256 public eventId;
    bool public attempted;
    bool public reentered;
    function attack(EventTicketNFT t, uint256 id) external payable {
        ticketContract = t; eventId = id;
        t.buyTicket{value: t.getEventDetails(id).price}(id, 1);
    }
    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        attempted = true;
        (reentered,) = address(ticketContract).call{value: ticketContract.getEventDetails(eventId).price}(abi.encodeCall(ticketContract.buyTicket, (eventId, 1)));
        return IERC721Receiver.onERC721Received.selector;
    }
}

contract RejectingReceiver { receive() external payable { revert("NO_ETH"); } }

contract ReentrantRevenueOrganizer {
    EventTicketNFT private _ticketContract;
    uint256 private _eventId;
    bool public attempted;
    bool public reentered;
    function create(EventTicketNFT ticketContract, uint256 price) external {
        _ticketContract = ticketContract;
        _eventId = ticketContract.createEvent(price, 5, block.timestamp - 1, block.timestamp + 300, block.timestamp + 600, block.timestamp + 7200, "test-reentrancy");
    }
    function withdraw() external { _ticketContract.withdrawEventRevenue(_eventId, payable(address(this))); }
    receive() external payable {
        attempted = true;
        (reentered,) = address(_ticketContract).call(abi.encodeCall(_ticketContract.withdrawEventRevenue, (_eventId, payable(address(this)))));
    }
}
