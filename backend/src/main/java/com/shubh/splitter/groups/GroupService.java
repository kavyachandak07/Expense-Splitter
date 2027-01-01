package com.shubh.splitter.groups;

import com.shubh.splitter.expenses.Expense;
import com.shubh.splitter.expenses.ExpenseRepository;
import com.shubh.splitter.groups.dto.*;
import com.shubh.splitter.users.User;
import com.shubh.splitter.users.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class GroupService {

    private final GroupRepository groupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupSecurityService groupSecurityService;
    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    public GroupService (GroupRepository groupRepository,GroupMemberRepository groupMemberRepository,
                          GroupSecurityService groupSecurityService ,
                          UserRepository userRepository,
                          ExpenseRepository expenseRepository)
    {
        this.groupRepository = groupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.groupSecurityService = groupSecurityService;
        this.userRepository = userRepository;
        this.expenseRepository = expenseRepository;
    }

    @Transactional
    public GroupSummaryResponse createGroup(Creategrouprequest request, User currentUser)
    {
        if(request == null || request.name()==null || request.name().isBlank())
        {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"invalid request");
        }

        Groups group = new Groups();
        group.setName(request.name());
        group.setCreatedBy(currentUser);
        Groups savedgroup = groupRepository.save(group);

        GroupMember createmember = new GroupMember();
        createmember.setGroup(savedgroup);
        createmember.setRole(GroupRole.ADMIN);
        createmember.setUser(currentUser);
        groupMemberRepository.save(createmember);

        return new GroupSummaryResponse(
                savedgroup.getName(),
                savedgroup.getId(),
                GroupRole.ADMIN,
                currentUser.getId(),
                Instant.now()
        );
    }

    @Transactional(readOnly = true)
    public List<GroupSummaryResponse> getmyGroups(User currentUser)
    {
        return groupMemberRepository.findByUser_Id(currentUser.getId())
                .stream().map(membership ->{
                      Groups g = membership.getGroup();
                      return new GroupSummaryResponse(
                              g.getName(),
                              g.getId(),
                              membership.getRole(),
                              g.getCreatedBy().getId(),
                              g.getCreatedAt()
                      );
                }).toList();
    }

    @Transactional(readOnly = true)
    public GroupDetailResponse getgroupbyId(UUID groupid , User currentUser)
    {
        groupSecurityService.assertMember(groupid,currentUser.getId());

        Groups group = groupRepository.findById(groupid)
                .orElseThrow(()-> new ResponseStatusException(HttpStatus.NOT_FOUND,"Group not found"));

        List<GroupMemberResponse> members = groupMemberRepository.findByGroup_Id(groupid)
                .stream().map(groupMember -> {
                    User u = groupMember.getUser();
                    return new GroupMemberResponse(
                            u.getId(),
                            u.getName(),
                            u.getEmail(),
                            u.getUpiId(),
                            groupMember.getRole(),
                            groupMember.getJoinedAt()
                    );
                }).toList();

        return new GroupDetailResponse(
                group.getId(),
                group.getName(),
                group.getCreatedBy().getId(),
                group.getCreatedBy().getName(),
                group.getCreatedAt(),
                members
        );
    }

    @Transactional
    public GroupMemberResponse addMember(UUID groupid, AddMemberRequest request,User currentuser)
    {
        GroupMember checkrole = groupSecurityService.assertMember(groupid,currentuser.getId());

        if(!checkrole.getRole().equals(GroupRole.ADMIN))
        {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN , "Only Group Admin are allowed to add");
        }

        if (request == null || request.email() == null || request.email().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Member email is required");
        }


        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        User targetUser = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(()-> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "User doesnt exist by this email"));

        Groups targetGroup = groupRepository.findById(groupid)
                .orElseThrow(()-> new ResponseStatusException(HttpStatus.NOT_FOUND,
                         "Group doesnt Exist"));

        if(groupMemberRepository.existsByGroup_IdAndUser_Id(groupid,targetUser.getId()))
        {
            throw new ResponseStatusException(HttpStatus.CONFLICT ,"User is already part of the group");
        }

        GroupMember newmember = new GroupMember();
        newmember.setRole(GroupRole.MEMBER);
        newmember.setUser(targetUser);
        newmember.setGroup(targetGroup);
        GroupMember savedmember = groupMemberRepository.save(newmember);

        return new GroupMemberResponse(
                targetUser.getId(),
                targetUser.getName(),
                targetUser.getEmail(),
                targetUser.getUpiId(),
                GroupRole.MEMBER,
                savedmember.getJoinedAt()
        );
    }

    @Transactional
    public void deleteGroup(UUID groupid, User currentUser) {
        GroupMember currentMember = groupSecurityService.assertMember(groupid, currentUser.getId());
        if (currentMember.getRole() != GroupRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only a group admin can delete this group");
        }

        List<Expense> expenses = expenseRepository.findByGroup_Id(groupid);
        expenseRepository.deleteAll(expenses);
        expenseRepository.flush();

        groupMemberRepository.deleteByGroup_Id(groupid);
        groupMemberRepository.flush();

        groupRepository.deleteById(groupid);
    }

}
