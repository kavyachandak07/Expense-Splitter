package com.shubh.splitter.groups.dto;

import com.shubh.splitter.groups.GroupRole;

import java.time.Instant;
import java.util.UUID;

public record GroupSummaryResponse(String name, UUID id, GroupRole CurrentUserrole ,UUID createdby ,
                                   Instant createdat) {
}
