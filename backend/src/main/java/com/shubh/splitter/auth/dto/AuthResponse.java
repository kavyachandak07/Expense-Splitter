package com.shubh.splitter.auth.dto;

import java.util.UUID;

public record AuthResponse(String token,
                           UUID userID,
                           String name,
                           String email) {
}
