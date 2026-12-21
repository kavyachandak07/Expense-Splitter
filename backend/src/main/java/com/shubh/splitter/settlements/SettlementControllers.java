package com.shubh.splitter.settlements;

import com.shubh.splitter.settlements.Dtos.SettlementPlanResponse;
import com.shubh.splitter.users.User;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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
}
