// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {ERC721Utils} from "@openzeppelin/contracts/token/ERC721/utils/ERC721Utils.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

abstract contract EventTicketDisputeCore is ERC721Enumerable, AccessControl, EIP712, ReentrancyGuard {
    bytes32 public constant ORGANIZER_ROLE = keccak256("ORGANIZER_ROLE");
    bytes32 public constant CHECKIN_TYPEHASH = keccak256("CheckIn(uint256 tokenId,uint256 eventId,uint256 nonce,uint256 deadline)");
    uint256 public constant MAX_BATCH = 10;
    uint256 public constant MAX_PROOF_TTL = 120;
    uint256 public constant CHECKIN_EARLY_WINDOW = 1 hours;
    uint256 public constant DISPUTE_WINDOW = 72 hours;
    uint256 public constant BPS = 10_000;
    address public immutable court;
    uint256 public immutable resolutionWindow;
    uint256 public immutable timeoutRefundBps;

    enum Lifecycle { Upcoming, SaleOpen, SaleClosed, SoldOut, Ongoing, Completed, Cancelled }

    struct TicketEvent {
        uint256 eventId;
        address organizer;
        uint256 price;
        uint256 maxSupply;
        uint256 maxPerWallet;
        uint256 sold;
        uint256 saleStart;
        uint256 saleEnd;
        uint256 eventStart;
        uint256 eventEnd;
        bool active;
        string metadataURI;
        uint256 revenue;
        uint256 withdrawable;
    }

    struct Settlement {
        bool cancelled;
        bool finalized;
        uint256 refunded;
        uint256 withdrawn;
    }

    struct Dispute {
        bool opened;
        uint256 refundPerTicket;
        uint256 reservedRefund;
    }

    struct EventFinancials {
        uint256 gross;
        uint256 escrow;
        uint256 refundLiability;
        uint256 refunded;
        uint256 withdrawable;
        uint256 withdrawn;
        bool finalized;
        bool cancellationAvailable;
    }

    uint256 public eventCount;
    uint256 public totalLiability;
    uint256 private _nextTokenId = 1;
    mapping(uint256 => TicketEvent) private _events;
    mapping(uint256 => uint256) private _ticketEvents;
    mapping(uint256 => bool) private _used;
    mapping(uint256 => bool) private _refunded;
    mapping(uint256 => Settlement) private _settlements;
    mapping(uint256 => Dispute) private _disputes;
    mapping(uint256 => bool) public disputeFiledByTicket;
    mapping(uint256 => uint256) public ticketNonces;
    mapping(uint256 => mapping(address => uint256)) public purchasedBy;

    error EventNotFound();
    error InvalidSchedule();
    error InvalidEventData();
    error NotEventOrganizer();
    error SaleClosed();
    error InvalidQuantity();
    error WalletPurchaseLimitExceeded();
    error SoldOut();
    error IncorrectPayment();
    error UnauthorizedStaff();
    error WrongEvent();
    error TicketAlreadyUsed();
    error ProofExpired();
    error ProofTooLong();
    error InvalidNonce();
    error InvalidSignature();
    error OutsideCheckinWindow();
    error NothingToWithdraw();
    error WithdrawalFailed();
    error UsedTicketLocked();
    error NotTicketOwner();
    error EventIsCancelled();
    error CancellationWindowClosed();
    error EventNotCancelled();
    error EventAlreadyFinalized();
    error SettlementUnavailable();
    error EventNotFinalized();
    error TicketAlreadyRefunded();
    error RefundTransferFailed();

    error DisputeWindowClosed();
    error DisputeAlreadyFiled();
    error DisputeRequired();
    error DisputePending();
    error CourtRequired();
    error ResolutionWindowClosed();
    error ResolutionWindowOpen();
    error TransferCutoff();

    event DisputeFiled(uint256 indexed eventId, uint256 indexed tokenId, address indexed claimant, bytes32 evidenceHash);
    event DisputeResolved(uint256 indexed eventId, uint256 refundBps, uint256 reservedRefund, bool timedOut);
    event EventCreated(uint256 indexed eventId, address indexed organizer, string metadataURI);
    event EventStatusUpdated(uint256 indexed eventId, bool active);
    event CheckinStaffUpdated(uint256 indexed eventId, address indexed staff, bool enabled);
    event TicketPurchased(uint256 indexed eventId, address indexed buyer, uint256 indexed firstTokenId, uint256 quantity, uint256 totalPaid);
    event TicketCheckedIn(uint256 indexed tokenId, uint256 indexed eventId, address indexed staff, address owner, uint256 nonce);
    event ProofInvalidated(uint256 indexed tokenId, uint256 nonce);
    event RevenueWithdrawn(uint256 indexed eventId, address indexed recipient, uint256 amount);
    event EventCancelled(uint256 indexed eventId, address indexed organizer);
    event TicketRefunded(uint256 indexed eventId, uint256 indexed tokenId, address indexed owner, address recipient, uint256 amount);
    event EventFinalized(uint256 indexed eventId);
    event RevenueReleased(uint256 indexed eventId, uint256 amount);

    constructor(address admin, address court_, uint256 resolutionWindow_, uint256 timeoutRefundBps_, string memory name_, string memory symbol_)
        ERC721(name_, symbol_) EIP712(name_, "1")
    {
        if (admin == address(0) || court_.code.length == 0 || resolutionWindow_ < 1 days ||
            resolutionWindow_ > 30 days || timeoutRefundBps_ > BPS) revert InvalidEventData();
        court = court_;
        resolutionWindow = resolutionWindow_;
        timeoutRefundBps = timeoutRefundBps_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ORGANIZER_ROLE, admin);
    }

    modifier onlyEventOrganizer(uint256 eventId) {
        if (getEventDetails(eventId).organizer != msg.sender) revert NotEventOrganizer();
        _;
    }

    function createEvent(uint256 price, uint256 maxSupply, uint256 maxPerWallet, uint256 saleStart, uint256 saleEnd, uint256 eventStart, uint256 eventEnd, string calldata metadataURI)
        external onlyRole(ORGANIZER_ROLE) returns (uint256 eventId)
    {
        if (saleStart >= saleEnd || saleEnd > eventStart || eventStart >= eventEnd || saleEnd <= block.timestamp || eventStart <= block.timestamp) revert InvalidSchedule();
        if (eventEnd > type(uint64).max - DISPUTE_WINDOW - resolutionWindow) revert InvalidSchedule();
        if (maxSupply == 0 || maxSupply > 1_000_000 || maxPerWallet == 0 || maxPerWallet > maxSupply || bytes(metadataURI).length == 0 || bytes(metadataURI).length > 512) revert InvalidEventData();
        eventId = ++eventCount;
        _events[eventId] = TicketEvent(eventId, msg.sender, price, maxSupply, maxPerWallet, 0, saleStart, saleEnd, eventStart, eventEnd, true, metadataURI, 0, 0);
        // Each staff role is managed by its event organizer role, not by other organizers.
        bytes32 manager = keccak256(abi.encode("EVENT_MANAGER", eventId));
        _grantRole(manager, msg.sender);
        _setRoleAdmin(checkinRole(eventId), manager);
        emit EventCreated(eventId, msg.sender, metadataURI);
    }

    function getEventDetails(uint256 eventId) public view returns (TicketEvent memory) {
        if (eventId == 0 || eventId > eventCount) revert EventNotFound();
        return _events[eventId];
    }

    function updateEventStatus(uint256 eventId, bool active) external onlyEventOrganizer(eventId) nonReentrant {
        if (_settlements[eventId].cancelled) revert EventIsCancelled();
        TicketEvent storage e = _events[eventId];
        if (block.timestamp >= e.saleEnd) revert SaleClosed();
        e.active = active;
        emit EventStatusUpdated(eventId, active);
    }

    function getEventLifecycle(uint256 eventId) public view returns (Lifecycle) {
        TicketEvent memory e = getEventDetails(eventId);
        if (_settlements[eventId].cancelled) return Lifecycle.Cancelled;
        if (block.timestamp > e.eventEnd) return Lifecycle.Completed;
        if (block.timestamp >= e.eventStart) return Lifecycle.Ongoing;
        if (block.timestamp < e.saleStart) return Lifecycle.Upcoming;
        if (!e.active || block.timestamp >= e.saleEnd) return Lifecycle.SaleClosed;
        if (e.sold == e.maxSupply) return Lifecycle.SoldOut;
        return Lifecycle.SaleOpen;
    }

    function getEventFinancials(uint256 eventId) public view returns (EventFinancials memory) {
        TicketEvent memory e = getEventDetails(eventId);
        Settlement storage s = _settlements[eventId];
        uint256 refundLiability = s.cancelled ? e.revenue - s.refunded : _disputes[eventId].reservedRefund;
        uint256 escrow = s.finalized ? refundLiability : e.revenue - s.refunded;
        return EventFinancials(e.revenue, escrow, refundLiability, s.refunded, e.withdrawable, s.withdrawn,
            s.finalized, !s.cancelled && !s.finalized && block.timestamp + CHECKIN_EARLY_WINDOW < e.eventStart);
    }

    function cancelEvent(uint256 eventId) external onlyEventOrganizer(eventId) nonReentrant {
        Settlement storage s = _settlements[eventId];
        if (s.cancelled) revert EventIsCancelled();
        if (s.finalized || block.timestamp + CHECKIN_EARLY_WINDOW >= _events[eventId].eventStart) revert CancellationWindowClosed();
        s.cancelled = true;
        _events[eventId].active = false;
        emit EventCancelled(eventId, msg.sender);
    }

    function disputeDeadlines(uint256 eventId) public view returns (uint256 filingEnd, uint256 resolutionEnd) {
        filingEnd = getEventDetails(eventId).eventEnd + DISPUTE_WINDOW;
        resolutionEnd = filingEnd + resolutionWindow;
    }

    function _fileDispute(uint256 eventId, uint256 tokenId, bytes32 evidenceHash) internal {
        if (_requireOwned(tokenId) != msg.sender) revert NotTicketOwner();
        if (_ticketEvents[tokenId] != eventId) revert WrongEvent();
        TicketEvent storage e = _events[eventId];
        if (_settlements[eventId].cancelled) revert EventIsCancelled();
        if (block.timestamp < e.eventEnd || block.timestamp >= e.eventEnd + DISPUTE_WINDOW) revert DisputeWindowClosed();
        if (e.price == 0 || evidenceHash == bytes32(0)) revert InvalidEventData();
        if (disputeFiledByTicket[tokenId]) revert DisputeAlreadyFiled();
        disputeFiledByTicket[tokenId] = true;
        _disputes[eventId].opened = true;
        emit DisputeFiled(eventId, tokenId, msg.sender, evidenceHash);
    }

    function finalizeEvent(uint256 eventId) external nonReentrant {
        (uint256 filingEnd,) = disputeDeadlines(eventId);
        if (block.timestamp < filingEnd) revert SettlementUnavailable();
        if (_disputes[eventId].opened) revert DisputePending();
        _finalize(eventId, 0);
    }

    function _resolveByCourt(uint256 eventId, uint256 refundBps) internal {
        if (msg.sender != court) revert CourtRequired();
        (uint256 filingEnd, uint256 resolutionEnd) = disputeDeadlines(eventId);
        if (block.timestamp < filingEnd) revert SettlementUnavailable();
        if (block.timestamp >= resolutionEnd) revert ResolutionWindowClosed();
        _resolve(eventId, refundBps, false);
    }

    function _hasDispute(uint256 eventId) internal view returns (bool) {
        return _disputes[eventId].opened;
    }

    function resolveTimedOutDispute(uint256 eventId) external nonReentrant {
        (, uint256 resolutionEnd) = disputeDeadlines(eventId);
        if (block.timestamp < resolutionEnd) revert ResolutionWindowOpen();
        _resolve(eventId, timeoutRefundBps, true);
    }

    function _resolve(uint256 eventId, uint256 refundBps, bool timedOut) private {
        if (!_disputes[eventId].opened) revert DisputeRequired();
        if (refundBps > BPS) revert InvalidEventData();
        _finalize(eventId, refundBps);
        emit DisputeResolved(eventId, refundBps, _disputes[eventId].reservedRefund, timedOut);
    }

    function _finalize(uint256 eventId, uint256 refundBps) private {
        Settlement storage s = _settlements[eventId];
        if (s.cancelled) revert EventIsCancelled();
        if (s.finalized) revert EventAlreadyFinalized();
        s.finalized = true;
        TicketEvent storage e = _events[eventId];
        Dispute storage d = _disputes[eventId];
        d.refundPerTicket = Math.mulDiv(e.price, refundBps, BPS);
        d.reservedRefund = d.refundPerTicket * e.sold;
        e.withdrawable = e.revenue - d.reservedRefund;
        emit EventFinalized(eventId);
        emit RevenueReleased(eventId, e.withdrawable);
    }

    function checkinRole(uint256 eventId) public pure returns (bytes32) {
        return keccak256(abi.encode("CHECKIN_STAFF", eventId));
    }

    function setCheckinStaff(uint256 eventId, address staff, bool enabled) external onlyEventOrganizer(eventId) {
        if (staff == address(0)) revert InvalidEventData();
        if (enabled) _grantRole(checkinRole(eventId), staff);
        else _revokeRole(checkinRole(eventId), staff);
        emit CheckinStaffUpdated(eventId, staff, enabled);
    }

    function isCheckinStaff(uint256 eventId, address staff) public view returns (bool) {
        return getEventDetails(eventId).organizer == staff || hasRole(checkinRole(eventId), staff);
    }

    function buyTicket(uint256 eventId, uint256 quantity) external payable nonReentrant {
        TicketEvent memory snapshot = getEventDetails(eventId);
        if (_settlements[eventId].cancelled) revert EventIsCancelled();
        if (!snapshot.active || block.timestamp < snapshot.saleStart || block.timestamp >= snapshot.saleEnd) revert SaleClosed();
        if (quantity == 0 || quantity > MAX_BATCH) revert InvalidQuantity();
        if (purchasedBy[eventId][msg.sender] + quantity > snapshot.maxPerWallet) revert WalletPurchaseLimitExceeded();
        if (snapshot.sold + quantity > snapshot.maxSupply) revert SoldOut();
        if (msg.value != snapshot.price * quantity) revert IncorrectPayment();
        _events[eventId].sold += quantity;
        purchasedBy[eventId][msg.sender] += quantity;
        _events[eventId].revenue += msg.value;
        totalLiability += msg.value;
        uint256 first = _nextTokenId;
        _nextTokenId += quantity;
        for (uint256 i; i < quantity; ++i) {
            uint256 tokenId = first + i;
            _ticketEvents[tokenId] = eventId;
            _mint(msg.sender, tokenId);
        }
        // Receiver callbacks run after ownership and accounting for the whole batch are visible.
        for (uint256 i; i < quantity; ++i) {
            ERC721Utils.checkOnERC721Received(msg.sender, address(0), msg.sender, first + i, "");
        }
        emit TicketPurchased(eventId, msg.sender, first, quantity, msg.value);
    }

    function getRefundStatus(uint256 tokenId) external view returns (address owner, uint256 amount, bool claimable, bool refunded) {
        owner = _requireOwned(tokenId);
        uint256 eventId = _ticketEvents[tokenId];
        refunded = _refunded[tokenId];
        (amount, claimable) = _refundOffer(eventId, tokenId);
    }

    function _refundOffer(uint256 eventId, uint256 tokenId) private view returns (uint256 amount, bool claimable) {
        if (_settlements[eventId].cancelled) return (_events[eventId].price, !_refunded[tokenId] && !_used[tokenId]);
        amount = _disputes[eventId].refundPerTicket;
        claimable = _settlements[eventId].finalized && amount != 0 && !_refunded[tokenId];
    }

    function claimRefund(uint256 tokenId, address payable recipient) external nonReentrant {
        address owner = _requireOwned(tokenId);
        if (owner != msg.sender) revert NotTicketOwner();
        if (recipient == address(0) || recipient == address(this)) revert InvalidEventData();
        uint256 eventId = _ticketEvents[tokenId];
        Settlement storage s = _settlements[eventId];
        if (_refunded[tokenId]) revert TicketAlreadyRefunded();
        (uint256 amount, bool claimable) = _refundOffer(eventId, tokenId);
        if (!claimable) revert EventNotCancelled();
        if (!s.cancelled) _disputes[eventId].reservedRefund -= amount;
        _refunded[tokenId] = true;
        ++ticketNonces[tokenId];
        s.refunded += amount;
        totalLiability -= amount;
        if (amount != 0) {
            (bool ok,) = recipient.call{value: amount}("");
            if (!ok) revert RefundTransferFailed();
        }
        emit TicketRefunded(eventId, tokenId, owner, recipient, amount);
    }

    function getTicketEvent(uint256 tokenId) public view returns (uint256) {
        _requireOwned(tokenId);
        return _ticketEvents[tokenId];
    }

    function getTicketStatus(uint256 tokenId) external view returns (
        uint256 eventId, address owner, bool used, uint256 nonce, uint256 refundAmount, bool claimable, bool refunded
    ) {
        owner = _requireOwned(tokenId);
        eventId = _ticketEvents[tokenId];
        used = _used[tokenId];
        refunded = _refunded[tokenId];
        nonce = ticketNonces[tokenId];
        (refundAmount, claimable) = _refundOffer(eventId, tokenId);
    }

    function isTicketUsed(uint256 tokenId) external view returns (bool) { _requireOwned(tokenId); return _used[tokenId]; }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        return _events[getTicketEvent(tokenId)].metadataURI;
    }

    function checkInWithProof(uint256 tokenId, uint256 eventId, uint256 nonce, uint256 deadline, bytes calldata signature) external nonReentrant {
        address owner = _requireOwned(tokenId);
        if (_ticketEvents[tokenId] != eventId) revert WrongEvent();
        if (_settlements[eventId].cancelled) revert EventIsCancelled();
        if (_refunded[tokenId]) revert TicketAlreadyRefunded();
        if (!isCheckinStaff(eventId, msg.sender)) revert UnauthorizedStaff();
        if (_used[tokenId]) revert TicketAlreadyUsed();
        if (deadline < block.timestamp) revert ProofExpired();
        if (deadline > block.timestamp + MAX_PROOF_TTL) revert ProofTooLong();
        if (ticketNonces[tokenId] != nonce) revert InvalidNonce();
        TicketEvent memory e = getEventDetails(eventId);
        if (block.timestamp + CHECKIN_EARLY_WINDOW < e.eventStart || block.timestamp >= e.eventEnd) revert OutsideCheckinWindow();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CHECKIN_TYPEHASH, tokenId, eventId, nonce, deadline)));
        if (!SignatureChecker.isValidSignatureNow(owner, digest, signature)) revert InvalidSignature();
        _used[tokenId] = true;
        ticketNonces[tokenId] = nonce + 1;
        emit TicketCheckedIn(tokenId, eventId, msg.sender, owner, nonce);
    }

    function invalidateProof(uint256 tokenId) external {
        if (_requireOwned(tokenId) != msg.sender) revert NotTicketOwner();
        emit ProofInvalidated(tokenId, ++ticketNonces[tokenId]);
    }

    function withdrawEventRevenue(uint256 eventId, address payable recipient) external onlyEventOrganizer(eventId) nonReentrant {
        if (recipient == address(0) || recipient == address(this)) revert InvalidEventData();
        Settlement storage s = _settlements[eventId];
        if (s.cancelled) revert EventIsCancelled();
        if (!s.finalized) revert EventNotFinalized();
        uint256 amount = _events[eventId].withdrawable;
        if (amount == 0) revert NothingToWithdraw();
        _events[eventId].withdrawable = 0;
        s.withdrawn += amount;
        totalLiability -= amount;
        (bool ok,) = recipient.call{value: amount}("");
        if (!ok) revert WithdrawalFailed();
        emit RevenueWithdrawn(eventId, recipient, amount);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = _ownerOf(tokenId);
        if (from != address(0)) {
            uint256 eventId = _ticketEvents[tokenId];
            if (_settlements[eventId].cancelled) revert EventIsCancelled();
            if (block.timestamp >= _events[eventId].eventEnd) revert TransferCutoff();
            if (_used[tokenId]) revert UsedTicketLocked();
            ++ticketNonces[tokenId];
        }
        return super._update(to, tokenId, auth);
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721Enumerable, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}

/// @notice Isolated V6.2 policy prototype preserved for comparison.
contract EventTicketDisputePrototype is EventTicketDisputeCore {
    constructor(address admin, address court_, uint256 resolutionWindow_, uint256 timeoutRefundBps_)
        EventTicketDisputeCore(admin, court_, resolutionWindow_, timeoutRefundBps_, "NFTicket Dispute Prototype", "NFTDP")
    {}

    function fileDispute(uint256 tokenId, bytes32 evidenceHash) external nonReentrant {
        _fileDispute(getTicketEvent(tokenId), tokenId, evidenceHash);
    }

    function resolveDispute(uint256 eventId, uint256 refundBps) external nonReentrant {
        _resolveByCourt(eventId, refundBps);
    }
}
