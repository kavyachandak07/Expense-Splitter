package com.shubh.splitter.auth;


import com.shubh.splitter.auth.dto.AuthResponse;
import com.shubh.splitter.auth.dto.Login;
import com.shubh.splitter.auth.dto.Signup;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
public class AuthController {
     private final AuthService authService;

     public AuthController(AuthService authService){
         this.authService = authService;
     }

     @PostMapping("/signup")
    public ResponseEntity<AuthResponse> signup(@RequestBody Signup request)
    {
         AuthResponse response = authService.SignUp(request);

         return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }
    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@RequestBody Login request)
    {
        AuthResponse response = authService.Login(request);

        return ResponseEntity.ok(response);
    }
}
