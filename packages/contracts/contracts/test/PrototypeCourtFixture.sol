// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IPrototypeCourtTarget {
    function resolveDispute(uint256 eventId, uint256 refusalOrRefundBps) external;
}

/// @dev Test double for a court contract. A deployment requires a separately approved court implementation.
contract PrototypeCourtFixture {
    mapping(address => uint8) private _votes;
    mapping(bytes32 => uint8) private _approvals;

    constructor(address[3] memory members) {
        for (uint8 i; i < 3; ++i) {
            require(members[i] != address(0) && _votes[members[i]] == 0);
            _votes[members[i]] = uint8(1 << i);
        }
    }

    function approve(address target, uint256 eventId, uint256 bps) external {
        uint8 vote = _votes[msg.sender];
        require(vote != 0);
        bytes32 decision = keccak256(abi.encode(target, eventId, bps));
        uint8 approvals = _approvals[decision];
        require(approvals & vote == 0);
        _approvals[decision] = approvals | vote;
        if (approvals != 0) IPrototypeCourtTarget(target).resolveDispute(eventId, bps);
    }
}
