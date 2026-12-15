package com.shubh.splitter.groups.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record GroupDetailResponse(UUID id,
                                  String name,
                                  UUID createdById,
                                  String createdByName,
                                  Instant createdAt,
                                  List<GroupMemberResponse> members) {
}
