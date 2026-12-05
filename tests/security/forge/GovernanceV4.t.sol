// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketNFTV4} from "../../../packages/contracts/contracts/EventTicketNFTV4.sol";
import {EventTicketDisputeCore} from "../../../packages/contracts/contracts/prototype/EventTicketDisputePrototype.sol";

interface GovernanceVm {
    function addr(uint256) external pure returns (address);
    function sign(uint256, bytes32) external pure returns (uint8, bytes32, bytes32);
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

    function check_noPrematureSettlement(uint32 elapsed) public {
        vm.assume(elapsed < 72 hours);
        ticket.createEvent(101, 10, 3, 99000, 101000, 108000, EVENT_END, "premature");
        vm.deal(buyer, 101);
        vm.prank(buyer);
        ticket.buyTicket{value: 101}(1, 1);
        vm.warp(EVENT_END + elapsed);
        try ticket.finalizeEvent(1) { assert(false); } catch {}
        EventTicketDisputeCore.EventFinancials memory row = ticket.getEventFinancials(1);
        assert(!row.finalized && row.withdrawable == 0 && row.escrow == 101);
        assert(ticket.totalLiability() == 101);
    }

    function check_noDuplicateRefund(uint8 amount) public {
        vm.assume(amount > 0 && amount <= 3);
        uint256 value = uint256(amount) * 101;
        ticket.createEvent(101, 10, 3, 99000, 101000, 108000, EVENT_END, "refund");
        vm.deal(buyer, value);
        vm.prank(buyer);
        ticket.buyTicket{value: value}(1, amount);
        ticket.cancelEvent(1);
        vm.prank(buyer);
        ticket.claimRefund(1, payable(buyer));
        vm.prank(buyer);
        try ticket.claimRefund(1, payable(buyer)) { assert(false); } catch {}
        assert(ticket.totalLiability() == value - 101);
        assert(address(ticket).balance == value - 101 && buyer.balance == 101);
    }

    function check_purchaseLimitIsCumulative(uint8 first) public {
        vm.assume(first > 0 && first <= 3);
        uint256 value = uint256(first) * 101;
        ticket.createEvent(101, 10, 3, 99000, 101000, 108000, EVENT_END, "limit");
        vm.deal(buyer, value + 303);
        vm.prank(buyer);
        ticket.buyTicket{value: value}(1, first);
        vm.prank(buyer);
        try ticket.buyTicket{value: 303}(1, 3) { assert(false); } catch {}
        assert(ticket.totalSupply() == first && ticket.purchasedBy(1, buyer) == first);
        assert(ticket.totalLiability() == value && address(ticket).balance == value);
    }

    function check_outsiderCannotWithdraw(uint8 amount) public {
        vm.assume(amount > 0 && amount <= 3);
        uint256 value = uint256(amount) * 101;
        ticket.createEvent(101, 10, 3, 99000, 101000, 108000, EVENT_END, "withdraw");
        vm.deal(buyer, value);
        vm.prank(buyer);
        ticket.buyTicket{value: value}(1, amount);
        vm.warp(EVENT_END + 72 hours);
        ticket.finalizeEvent(1);
        vm.prank(buyer);
        try ticket.withdrawEventRevenue(1, payable(buyer)) { assert(false); } catch {}
        assert(ticket.getEventFinancials(1).withdrawable == value);
        assert(ticket.totalLiability() == value && address(ticket).balance == value);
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
    uint256 private constant START = 108000;
    uint256 private constant END = 109000;
    uint256 private constant SALE_END = 101000;
    uint256 private constant CAP = 15;
    uint256 private constant LIMIT = 5;
    address private constant SECOND_ORGANIZER = address(0xAA02);
    address private constant STAFF_A = address(0xBB01);
    address private constant STAFF_B = address(0xBB02);
    address private constant OPERATOR = address(0xCC01);
    address private constant OUTSIDER = address(0xCC02);
    bytes32 private constant DOMAIN = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant CHECKIN = keccak256("CheckIn(uint256 tokenId,uint256 eventId,uint256 nonce,uint256 deadline)");
    AccountingCourt private immutable court;
    EventTicketNFTV4 public immutable ticket;
    bytes32 private immutable domain;
    struct Book {
        uint256 gross;
        uint256 sold;
        uint256 refundPerTicket;
        uint256 refunded;
        uint256 withdrawn;
        bool cancelled;
        bool disputed;
        bool settled;
    }
    struct TicketModel {
        address owner;
        uint256 eventId;
        uint256 nonce;
        bool used;
        bool refunded;
        bool disputed;
        bool approved;
    }
    mapping(uint256 => Book) public books;
    mapping(uint256 => TicketModel) public tickets;
    mapping(uint256 => mapping(address => uint256)) public purchases;
    mapping(uint256 => mapping(address => bool)) public staff;
    mapping(bytes4 => uint256) public successes;
    mapping(bytes4 => uint256) public skips;
    mapping(bytes4 => uint256) public denials;
    uint256 public totalMinted;

    constructor() {
        court = new AccountingCourt();
        ticket = new EventTicketNFTV4(address(this), address(court));
        domain = keccak256(abi.encode(DOMAIN, keccak256("NFTicket V4"), keccak256("1"), block.chainid, address(ticket)));
        ticket.grantRole(ticket.ORGANIZER_ROLE(), SECOND_ORGANIZER);
        ticket.createEvent(PRICE, CAP, LIMIT, 99000, SALE_END, START, END, "first");
        vm.prank(SECOND_ORGANIZER);
        ticket.createEvent(PRICE, CAP, LIMIT, 99000, SALE_END, START, END, "second");
        recordPurchase(1, vm.addr(1), 2);
        recordPurchase(2, vm.addr(2), 2);
    }

    function organizer(uint256 eventId) private view returns (address) {
        return eventId == 1 ? address(this) : SECOND_ORGANIZER;
    }

    function recordPurchase(uint256 eventId, address buyer, uint256 count) private {
        uint256 value = PRICE * count;
        vm.deal(buyer, value);
        vm.prank(buyer);
        ticket.buyTicket{value: value}(eventId, count);
        books[eventId].gross += value;
        books[eventId].sold += count;
        purchases[eventId][buyer] += count;
        for (uint256 i; i < count; ++i) {
            tickets[++totalMinted].owner = buyer;
            tickets[totalMinted].eventId = eventId;
        }
    }

    function buy(uint8 eventSeed, uint8 buyerSeed, uint8 quantity) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        address buyer = vm.addr(1 + uint256(buyerSeed) % 3);
        uint256 count = 1 + uint256(quantity) % 3;
        Book storage book = books[eventId];
        if (book.cancelled || block.timestamp >= SALE_END || purchases[eventId][buyer] + count > LIMIT ||
            book.sold + count > CAP) { ++skips[msg.sig]; return; }
        recordPurchase(eventId, buyer, count);
        ++successes[msg.sig];
    }

    function advance(uint8 jump) external {
        uint256 now = block.timestamp;
        uint256 boundary = now < SALE_END ? SALE_END : now < START - 1 hours ? START - 1 hours :
            now < END ? END : now < END + 72 hours ? END + 72 hours : END + 72 hours + 14 days;
        if (now >= boundary) { ++skips[msg.sig]; return; }
        vm.warp(uint256(jump) % 4 == 0 ? boundary : now + 1 + (boundary - now) / 8);
        ++successes[msg.sig];
    }

    function cancel(uint8 eventSeed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        Book storage book = books[eventId];
        if (book.cancelled || block.timestamp >= START - 1 hours) { ++skips[msg.sig]; return; }
        vm.prank(organizer(eventId));
        ticket.cancelEvent(eventId);
        book.cancelled = true;
        book.refundPerTicket = PRICE;
        ++successes[msg.sig];
    }

    function toggleStaff(uint8 eventSeed, bool second, bool allowed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        address account = second ? STAFF_B : STAFF_A;
        vm.prank(organizer(eventId));
        ticket.setCheckinStaff(eventId, account, allowed);
        staff[eventId][account] = allowed;
        ++successes[msg.sig];
    }

    function approve(uint8 tokenSeed) external {
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        TicketModel storage item = tickets[tokenId];
        vm.prank(item.owner);
        ticket.approve(OPERATOR, tokenId);
        item.approved = true;
        ++successes[msg.sig];
    }

    function transfer(uint8 tokenSeed, uint8 buyerSeed, bool operator) external {
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        TicketModel storage item = tickets[tokenId];
        address to = vm.addr(1 + uint256(buyerSeed) % 3);
        if (item.used || books[item.eventId].cancelled || block.timestamp >= END ||
            (operator && !item.approved)) { ++skips[msg.sig]; return; }
        vm.prank(operator ? OPERATOR : item.owner);
        ticket.transferFrom(item.owner, to, tokenId);
        item.owner = to;
        item.approved = false;
        ++item.nonce;
        ++successes[msg.sig];
    }

    function checkIn(uint8 tokenSeed, bool second) external {
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        TicketModel storage item = tickets[tokenId];
        address account = second ? STAFF_B : STAFF_A;
        if (item.used || books[item.eventId].cancelled || block.timestamp < START - 1 hours ||
            block.timestamp >= END || !staff[item.eventId][account]) { ++skips[msg.sig]; return; }
        uint256 key = item.owner == vm.addr(1) ? 1 : item.owner == vm.addr(2) ? 2 : 3;
        uint256 deadline = block.timestamp + 60;
        bytes32 structHash = keccak256(abi.encode(CHECKIN, tokenId, item.eventId, item.nonce, deadline));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        vm.prank(account);
        ticket.checkInWithProof(tokenId, item.eventId, item.nonce, deadline, abi.encodePacked(r, s, v));
        item.used = true;
        ++item.nonce;
        ++successes[msg.sig];
    }

    function file(uint8 tokenSeed) external {
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        TicketModel storage item = tickets[tokenId];
        Book storage book = books[item.eventId];
        if (book.cancelled || item.disputed || block.timestamp < END ||
            block.timestamp >= END + 72 hours) { ++skips[msg.sig]; return; }
        vm.prank(item.owner);
        ticket.openDispute(item.eventId, tokenId, bytes32(tokenId));
        item.disputed = true;
        book.disputed = true;
        ++successes[msg.sig];
    }

    function settle(uint8 eventSeed, uint16 rate) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        Book storage book = books[eventId];
        if (book.cancelled || book.settled || block.timestamp < END + 72 hours) { ++skips[msg.sig]; return; }
        if (!book.disputed) {
            ticket.finalizeEvent(eventId);
        } else if (block.timestamp >= END + 72 hours + 14 days) {
            ticket.resolveTimedOutDispute(eventId);
            book.refundPerTicket = PRICE;
        } else {
            uint256 bps = uint256(rate) % 10001;
            court.resolve(ticket, eventId, bps);
            book.refundPerTicket = PRICE * bps / 10000;
        }
        book.settled = true;
        ++successes[msg.sig];
    }

    function payout(uint8 tokenSeed) external {
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        TicketModel storage item = tickets[tokenId];
        Book storage book = books[item.eventId];
        uint256 amount = book.refundPerTicket;
        if (amount == 0 || item.refunded) { ++skips[msg.sig]; return; }
        uint256 beforeBalance = item.owner.balance;
        vm.prank(item.owner);
        ticket.claimRefund(tokenId, payable(item.owner));
        assert(item.owner.balance == beforeBalance + amount);
        book.refunded += amount;
        item.refunded = true;
        ++item.nonce;
        ++successes[msg.sig];
    }

    function withdraw(uint8 eventSeed) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        Book storage book = books[eventId];
        uint256 amount = book.gross - book.refundPerTicket * book.sold - book.withdrawn;
        if (!book.settled || amount == 0) { ++skips[msg.sig]; return; }
        address owner = organizer(eventId);
        uint256 beforeBalance = owner.balance;
        vm.prank(owner);
        ticket.withdrawEventRevenue(eventId, payable(owner));
        assert(owner.balance == beforeBalance + amount);
        book.withdrawn += amount;
        ++successes[msg.sig];
    }

    function rejectUnauthorized(uint8 eventSeed, uint8 tokenSeed, bool refund) external {
        uint256 eventId = 1 + uint256(eventSeed) % 2;
        uint256 tokenId = 1 + uint256(tokenSeed) % totalMinted;
        vm.prank(OUTSIDER);
        if (refund) {
            try ticket.claimRefund(tokenId, payable(OUTSIDER)) { assert(false); } catch {}
        } else {
            try ticket.withdrawEventRevenue(eventId, payable(OUTSIDER)) { assert(false); } catch {}
        }
        ++denials[msg.sig];
    }

    function assertModel() external view {
        uint256 liability;
        assert(ticket.totalSupply() == totalMinted);
        for (uint256 eventId = 1; eventId <= 2; ++eventId) {
            Book storage book = books[eventId];
            EventTicketDisputeCore.EventFinancials memory row = ticket.getEventFinancials(eventId);
            uint256 reserve = book.refundPerTicket * book.sold - book.refunded;
            uint256 escrow = book.settled ? reserve : book.gross - book.refunded;
            uint256 withdrawable = book.settled ? book.gross - book.refundPerTicket * book.sold - book.withdrawn : 0;
            assert(ticket.getEventDetails(eventId).sold == book.sold);
            assert(row.gross == book.gross && row.refunded == book.refunded && row.withdrawn == book.withdrawn);
            assert(row.refundLiability == reserve && row.escrow == escrow && row.withdrawable == withdrawable);
            assert(book.gross == escrow + withdrawable + book.refunded + book.withdrawn);
            for (uint256 key = 1; key <= 3; ++key) {
                address buyer = vm.addr(key);
                assert(ticket.purchasedBy(eventId, buyer) == purchases[eventId][buyer]);
            }
            assert(ticket.isCheckinStaff(eventId, STAFF_A) == staff[eventId][STAFF_A]);
            assert(ticket.isCheckinStaff(eventId, STAFF_B) == staff[eventId][STAFF_B]);
            liability += escrow + withdrawable;
        }
        for (uint256 tokenId = 1; tokenId <= totalMinted; ++tokenId) {
            TicketModel storage item = tickets[tokenId];
            assert(ticket.ownerOf(tokenId) == item.owner && ticket.getTicketEvent(tokenId) == item.eventId);
            assert(ticket.ticketNonces(tokenId) == item.nonce && ticket.isTicketUsed(tokenId) == item.used);
            assert(ticket.disputeFiledByTicket(tokenId) == item.disputed);
            (, , , bool refunded) = ticket.getRefundStatus(tokenId);
            assert(refunded == item.refunded);
        }
        assert(liability == ticket.totalLiability() && liability == address(ticket).balance);
    }

    receive() external payable {}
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

    function test_modelReachesAdmissionDisputePartialPayoutAndWithdrawal() public {
        handler.buy(0, 2, 2);
        handler.approve(0);
        handler.transfer(0, 1, true);
        handler.toggleStaff(0, false, true);
        handler.advance(0);
        handler.advance(0);
        handler.checkIn(0, false);
        handler.advance(0);
        handler.file(0);
        handler.advance(0);
        handler.settle(0, 3000);
        handler.payout(0);
        handler.withdraw(0);
        handler.rejectUnauthorized(1, 0, true);
        handler.assertModel();
        assert(handler.successes(handler.checkIn.selector) == 1);
        assert(handler.successes(handler.payout.selector) == 1);
        assert(handler.successes(handler.withdraw.selector) == 1);
        assert(handler.denials(handler.rejectUnauthorized.selector) == 1);
    }

    function invariant_eventScopesConserveLiability() public view {
        handler.assertModel();
    }
}
