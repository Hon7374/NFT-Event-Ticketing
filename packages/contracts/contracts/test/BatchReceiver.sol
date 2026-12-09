// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {EventTicketNFTV2} from "../EventTicketNFTV2.sol";

contract BatchReceiver is IERC721Receiver {
    EventTicketNFTV2 private immutable _ticket;
    uint256 private _eventId;
    uint256 private _first;
    uint256 private _quantity;
    uint256 private _rejectToken;
    uint256 private _paid;
    uint256 private _priorLiability;
    uint256 private _priorGross;
    uint256 private _priorSold;
    uint256 public callbacks;

    constructor(EventTicketNFTV2 ticket) { _ticket = ticket; }

    function purchase(uint256 eventId, uint256 first, uint256 quantity, uint256 rejectToken) external payable {
        _eventId = eventId;
        _first = first;
        _quantity = quantity;
        _rejectToken = rejectToken;
        _paid = msg.value;
        _priorLiability = _ticket.totalLiability();
        EventTicketNFTV2.TicketEvent memory beforePurchase = _ticket.getEventDetails(eventId);
        _priorGross = beforePurchase.revenue;
        _priorSold = beforePurchase.sold;
        callbacks = 0;
        _ticket.buyTicket{value: msg.value}(eventId, quantity);
    }

    function onERC721Received(address operator, address from, uint256 id, bytes calldata data) external returns (bytes4) {
        require(msg.sender == address(_ticket) && operator == address(this) && from == address(0) && data.length == 0);
        require(id == _first + callbacks);
        require(_ticket.totalLiability() == _priorLiability + _paid);
        require(address(_ticket).balance >= _ticket.totalLiability());
        require(_ticket.getEventFinancials(_eventId).gross == _priorGross + _paid);
        require(_ticket.getEventDetails(_eventId).sold == _priorSold + _quantity);
        for (uint256 offset; offset < _quantity; ++offset) {
            uint256 tokenId = _first + offset;
            require(_ticket.ownerOf(tokenId) == address(this));
            require(_ticket.getTicketEvent(tokenId) == _eventId);
            require(_ticket.ticketNonces(tokenId) == 0);
        }
        ++callbacks;
        return id == _rejectToken ? bytes4(0) : IERC721Receiver.onERC721Received.selector;
    }
}
