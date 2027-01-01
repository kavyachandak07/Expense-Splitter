package com.shubh.splitter.groups;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GroupMemberRepository extends JpaRepository<GroupMember, UUID> {

    boolean existsByGroup_IdAndUser_Id(UUID groupId, UUID userId);

    Optional<GroupMember> findByGroup_IdAndUser_Id(UUID groupId, UUID userId);

    List<GroupMember> findByUser_Id(UUID userId);

    List<GroupMember> findByGroup_Id(UUID groupId);

    void deleteByGroup_Id(UUID groupId);
}
// spring automatically understands what query we want to do by reading the function names
// like findByGroupId  will find by group id