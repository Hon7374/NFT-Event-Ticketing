// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {EventTicketNFTV3} from "../EventTicketNFTV3.sol";

contract V3ReceiverFixture is IERC721Receiver {
    EventTicketNFTV3 private immutable _ticket;
    uint256 private _rejectAt;
    uint256 public callbacks;

    constructor(EventTicketNFTV3 ticket) { _ticket = ticket; }

    function buy(uint256 eventId, uint256 quantity, uint256 rejectAt) external payable {
        _rejectAt = rejectAt;
        _ticket.buyTicket{value: msg.value}(eventId, quantity);
    }

    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external returns (bytes4) {
        require(msg.sender == address(_ticket));
        require(_ticket.ownerOf(tokenId) == address(this));
        require(address(_ticket).balance >= _ticket.totalLiability());
        return ++callbacks == _rejectAt ? bytes4(0) : IERC721Receiver.onERC721Received.selector;
    }
}
