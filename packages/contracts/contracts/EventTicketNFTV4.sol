// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EventTicketDisputeCore} from "./prototype/EventTicketDisputePrototype.sol";

interface ILocalDisputeSafe {
    function getThreshold() external view returns (uint256);
    function getOwners() external view returns (address[] memory);
    function isOwner(address owner) external view returns (bool);
    function getModulesPaginated(address start, uint256 pageSize) external view returns (address[] memory, address);
}

/// @notice NFTicket financial governance for the Hardhat Local sandbox.
contract EventTicketNFTV4 is EventTicketDisputeCore {
    uint256 public constant CONTRACT_VERSION = 4;
    uint256 public constant LOCAL_CHAIN_ID = 31337;
    address private constant SAFE_MODULE_SENTINEL = address(1);

    enum GovernancePhase { Upcoming, SaleOpen, SaleClosed, Ongoing, DisputeWindow, Disputed, Resolved, RefundAvailable, Finalized, Cancelled, SettlementAvailable }

    mapping(uint256 => uint256) public disputeCount;
    mapping(uint256 => bytes32) public disputeEvidence;
    mapping(uint256 => bytes32) public decisionHash;

    error WrongNetwork();
    error InvalidCourt();
    error OrganizerIsCourtOwner();

    event DecisionRecorded(uint256 indexed eventId, bytes32 indexed decision, uint256 refundBps);

    constructor(address admin, address safe)
        EventTicketDisputeCore(admin, safe, 14 days, BPS, "NFTicket V4", "NFTKT4")
    {
        if (block.chainid != LOCAL_CHAIN_ID) revert WrongNetwork();
        _requireCourtPolicy(address(0));
    }

    function openDispute(uint256 eventId, uint256 tokenId, bytes32 evidenceHash) external nonReentrant {
        _fileDispute(eventId, tokenId, evidenceHash);
        disputeEvidence[tokenId] = evidenceHash;
        ++disputeCount[eventId];
    }

    /// @dev Each event permits one decision. Safe's transaction nonce binds each authorization.
    function resolveDispute(uint256 eventId, uint256 refundBps, bytes32 decision) external nonReentrant {
        if (msg.sender != court) revert CourtRequired();
        if (decision == bytes32(0)) revert InvalidEventData();
        _requireCourtPolicy(getEventDetails(eventId).organizer);
        _resolveByCourt(eventId, refundBps);
        decisionHash[eventId] = decision;
        emit DecisionRecorded(eventId, decision, refundBps);
    }

    function getGovernancePhase(uint256 eventId) external view returns (GovernancePhase) {
        TicketEvent memory e = getEventDetails(eventId);
        EventFinancials memory f = getEventFinancials(eventId);
        if (getEventLifecycle(eventId) == Lifecycle.Cancelled) return GovernancePhase.Cancelled;
        if (f.finalized) {
            if (f.refundLiability > 0) return GovernancePhase.RefundAvailable;
            if (_hasDispute(eventId) && f.withdrawable > 0) return GovernancePhase.Resolved;
            return GovernancePhase.Finalized;
        }
        if (block.timestamp >= e.eventEnd) {
            if (block.timestamp < e.eventEnd + DISPUTE_WINDOW) return GovernancePhase.DisputeWindow;
            return _hasDispute(eventId) ? GovernancePhase.Disputed : GovernancePhase.SettlementAvailable;
        }
        if (block.timestamp >= e.eventStart) return GovernancePhase.Ongoing;
        if (block.timestamp < e.saleStart) return GovernancePhase.Upcoming;
        if (!e.active || block.timestamp >= e.saleEnd || e.sold == e.maxSupply) return GovernancePhase.SaleClosed;
        return GovernancePhase.SaleOpen;
    }

    function _requireCourtPolicy(address organizer) private view {
        ILocalDisputeSafe safe = ILocalDisputeSafe(court);
        if (safe.getThreshold() != 2 || safe.getOwners().length != 3) revert InvalidCourt();
        (address[] memory modules, address next) = safe.getModulesPaginated(SAFE_MODULE_SENTINEL, 1);
        if (modules.length != 0 || next != SAFE_MODULE_SENTINEL) revert InvalidCourt();
        if (organizer != address(0) && (organizer == court || safe.isOwner(organizer))) revert OrganizerIsCourtOwner();
    }
}
