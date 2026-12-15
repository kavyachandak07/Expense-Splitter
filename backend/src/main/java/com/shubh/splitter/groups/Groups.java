package com.shubh.splitter.groups;

import com.shubh.splitter.users.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "groups")
@Getter
@Setter
public class Groups {

       @Id
       @GeneratedValue(strategy = GenerationType.UUID)
       @Column(name = "id",updatable = false)
       private UUID id;

       @Column(name = "name",nullable = false)
       private String name;

      @ManyToOne(fetch = FetchType.LAZY, optional = false)
      @JoinColumn(name = "created_by", nullable = false)
      private User createdBy;

      @Column(name = "created_at", nullable = false, updatable = false)
      private Instant createdAt;

      public Groups() {}

      @PrePersist
      protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
      }

}
