package com.shubh.splitter.security;

import org.springframework.beans.factory.annotation.Value;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;


@Service
public class JwtService {
      private final SecretKey signingKey;
      private final long expirationtime;

    public JwtService(
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.expiration-ms:86400000}") long expirationtime) {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("JWT_SECRET must be at least 32 bytes long");
        }
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationtime = expirationtime;
    }
    public String generateToken(UUID userId,String email)
    {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(userId.toString())
                .claim("email",email)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(expirationtime)))
                .signWith(signingKey)
                .compact();
    }

    public UUID extractUserId(String token)
    {
         Claims claim = ParseClaims(token);
         return UUID.fromString(claim.getSubject());
    }

    public boolean isTokenValid(String token)
    {
        try{
            Claims claim = ParseClaims(token);
            return (claim.getExpiration()!=null || claim.getExpiration().after(new Date()));
        }
        catch(Exception ex)
        {
            return false;
        }
    }

    private Claims ParseClaims(String token)
    {
        return Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
