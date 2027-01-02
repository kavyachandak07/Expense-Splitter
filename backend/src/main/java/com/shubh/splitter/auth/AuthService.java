package com.shubh.splitter.auth;


import com.shubh.splitter.auth.dto.AuthResponse;
import com.shubh.splitter.auth.dto.Login;
import com.shubh.splitter.auth.dto.Signup;
import com.shubh.splitter.security.JwtService;
import com.shubh.splitter.users.User;
import com.shubh.splitter.users.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;

@Service
public class AuthService {
      private final UserRepository userRepository;
      private final JwtService jwtService;
      private final PasswordEncoder passwordEncoder;

      public  AuthService(UserRepository userRepository,JwtService jwtService , PasswordEncoder passwordEncoder)
      {
          this.userRepository = userRepository;
          this.jwtService = jwtService;
          this.passwordEncoder = passwordEncoder;
      }
      @Transactional
      public AuthResponse SignUp(Signup resquest)
      {
          String normalizedemail = resquest.email().trim().toLowerCase(Locale.ROOT);

          if(userRepository.existsByEmail(normalizedemail)){
              throw new ResponseStatusException(HttpStatus.CONFLICT,"this email account already exist");
          }

          User user = new User();
          user.setName(resquest.name().trim());
          user.setEmail(normalizedemail);  // future add verification for email is real or not similarly for upi id
          user.setUpiId(resquest.upiId() != null ? resquest.upiId().trim() : null);  // upi id is optional
          user.setPasswordHash(passwordEncoder.encode(resquest.password()));

          User saveuser = userRepository.save(user);
          String token = jwtService.generateToken(saveuser.getId(),normalizedemail);

          return new AuthResponse(token,saveuser.getId(),saveuser.getName(), normalizedemail);
      }
      public AuthResponse Login(Login request)
      {
          String normalizedemail = request.email().trim().toLowerCase(Locale.ROOT);

          User user = userRepository.findByEmail(normalizedemail).orElseThrow(()-> new ResponseStatusException(HttpStatus.UNAUTHORIZED
                       ,"invalid email"));

          if(!passwordEncoder.matches(request.password(), user.getPasswordHash()))
          {
             throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"invalid password");
          }
          String token = jwtService.generateToken(user.getId(),normalizedemail);
          return new AuthResponse(token,user.getId(),user.getName(),normalizedemail);
      }
}
