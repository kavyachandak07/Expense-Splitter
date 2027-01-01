package com.shubh.splitter.groups;


import com.shubh.splitter.groups.dto.*;
import com.shubh.splitter.users.User;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/groups")
public class GroupController {

      private final GroupService groupService;

      public GroupController(GroupService groupService)
      {
          this.groupService = groupService;
      }

      @PostMapping
      public ResponseEntity<GroupSummaryResponse> createGroup(
              @RequestBody Creategrouprequest request,@AuthenticationPrincipal User currentuser)
      {
          GroupSummaryResponse created = groupService.createGroup(request,currentuser);
          return ResponseEntity.status(HttpStatus.CREATED).body(created);
      }

      @GetMapping
      public ResponseEntity<List<GroupSummaryResponse>> getmyGroup(
              @AuthenticationPrincipal User currentUser)
      {
          return ResponseEntity.ok(groupService.getmyGroups(currentUser));
      }

      @GetMapping("/{id}")
    public ResponseEntity<GroupDetailResponse> getgroupbyId(@PathVariable("id") UUID groupid ,
                                                            @AuthenticationPrincipal User currentuser)
      {
          return ResponseEntity.ok(groupService.getgroupbyId(groupid,currentuser));
      }

      @PostMapping("/{id}/members")
    public ResponseEntity<GroupMemberResponse> addMember(
              @PathVariable("id") UUID groupid, @RequestBody AddMemberRequest request,
              @AuthenticationPrincipal User currentUser)
      {
          GroupMemberResponse added = groupService.addMember(groupid,request,currentUser);
          return ResponseEntity.status(HttpStatus.CREATED).body(added);
      }

      @DeleteMapping("/{id}")
      public ResponseEntity<Void> deleteGroup(
              @PathVariable("id") UUID groupid,
              @AuthenticationPrincipal User currentUser)
      {
          groupService.deleteGroup(groupid, currentUser);
          return ResponseEntity.noContent().build();
      }
}
