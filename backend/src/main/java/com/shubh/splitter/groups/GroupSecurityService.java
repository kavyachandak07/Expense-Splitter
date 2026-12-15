package com.shubh.splitter.groups;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class GroupSecurityService {

    private final GroupMemberRepository groupMemberRepository;
    private final GroupRepository groupRepository;

    public GroupSecurityService(GroupRepository groupRepository,
                                GroupMemberRepository groupMemberRepository)
    {
        this.groupMemberRepository = groupMemberRepository;
        this.groupRepository = groupRepository;
    }

    public GroupMember assertMember(UUID groupid, UUID userid)
    {
        if(!groupRepository.existsById(groupid))
        {
             throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Group not Found");
        }
        return groupMemberRepository.findByGroup_IdAndUser_Id(groupid,userid)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "User is not a member of this group"));
    }
}
