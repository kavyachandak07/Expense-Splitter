package com.shubh.splitter.expenses;


import com.shubh.splitter.expenses.dto.CreateExpenseRequest;
import com.shubh.splitter.expenses.dto.CreateExpenseResponse;
import com.shubh.splitter.expenses.dto.MemberBalanceReport;
import com.shubh.splitter.users.User;
import jakarta.persistence.GeneratedValue;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/groups/{groupId}")
public class ExpenseController {
      private final ExpensesService expensesService;

      public ExpenseController(ExpensesService expensesService)
      {
          this.expensesService = expensesService;
      }

      @PostMapping("/expenses")
      public ResponseEntity<CreateExpenseResponse> createExpense(
              @PathVariable("groupId") UUID groupId,
              @RequestBody CreateExpenseRequest request,
              @AuthenticationPrincipal User user
              ){
          return ResponseEntity.status(HttpStatus.CREATED).body(expensesService
                  .createExpense(groupId,request,user));
      }
      @GetMapping("/expenses")
      public ResponseEntity<List<CreateExpenseResponse>> getExpenses(
              @PathVariable("groupId") UUID groupId,
              @AuthenticationPrincipal User user
      ){
          return ResponseEntity.ok(expensesService.getGroupExpenses(
                  groupId,user
          ));
      }

      @GetMapping("/balances")
     public ResponseEntity<List<MemberBalanceReport>>  getGroupBalance(
              @PathVariable("groupId") UUID groupId,
              @AuthenticationPrincipal User user
      ){
          return ResponseEntity.ok(expensesService.getGroupBalance(
                  groupId,user
          ));
      }

      @PutMapping("/expenses/{expenseId}")
    public ResponseEntity<CreateExpenseResponse> updateResponse(
           @PathVariable("groupId") UUID groupId,
           @PathVariable("expenseId") UUID expenseId,
           @RequestBody CreateExpenseRequest request,
           @AuthenticationPrincipal User currentUser
      ){
          return ResponseEntity.ok(expensesService.updateExpense(groupId,expenseId,request,currentUser));
      }

      @DeleteMapping("/expenses/{expenseId}")
    public ResponseEntity<Void> deleteExpense(
              @PathVariable("groupId") UUID groupId,
              @PathVariable("expenseId") UUID expenseId,
              @AuthenticationPrincipal User currentUser
      ){
          expensesService.deleteExpense(groupId,expenseId,currentUser);
          return ResponseEntity.noContent().build();
      }
}
