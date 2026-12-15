package com.shubh.splitter.groups.dto;

import com.shubh.splitter.groups.GroupRole;

import java.time.Instant;
import java.util.UUID;

public record GroupMemberResponse(
        UUID userId,
        String name,
        String email,
        String upiId,
        GroupRole role,
        Instant joinedAt
) {}