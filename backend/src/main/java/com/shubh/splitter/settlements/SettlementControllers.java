package com.shubh.splitter.settlements;

import com.shubh.splitter.settlements.Dtos.CreateSettlementRequest;
import com.shubh.splitter.settlements.Dtos.SettlementPlanResponse;
import com.shubh.splitter.settlements.Dtos.SettlementRecordResponse;
import com.shubh.splitter.users.User;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/groups/{groupId}/settlements")
public class SettlementControllers {

    private  final SettlementService settlementService;
    public SettlementControllers(SettlementService settlementService)
    {
        this.settlementService = settlementService;
    }
     @GetMapping("/suggestions")
    public ResponseEntity<SettlementPlanResponse> getSettlementPlan(
             @PathVariable("groupId") UUID groupId,
             @AuthenticationPrincipal User currentUser)
     {
         return ResponseEntity.ok(settlementService.buildPlan(groupId,currentUser));
     }
    @PostMapping
    public ResponseEntity<SettlementRecordResponse> createSettlement(
            @PathVariable("groupId") UUID groupId,
            @RequestBody CreateSettlementRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        SettlementRecordResponse response = settlementService.recordSettlement(groupId, currentUser, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }
    @GetMapping
    public ResponseEntity<List<SettlementRecordResponse>> getSettlements(
            @PathVariable("groupId") UUID groupId,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(settlementService.getGroupSettlements(groupId, currentUser));
    }
    @DeleteMapping("/{settlementId}")
    public ResponseEntity<Void> deleteSettlement(
            @PathVariable("groupId") UUID groupId,
            @PathVariable("settlementId") UUID settlementId,
            @AuthenticationPrincipal User currentUser
    ) {
        settlementService.deleteSettlement(groupId, settlementId, currentUser);
        return ResponseEntity.noContent().build();
    }

}
