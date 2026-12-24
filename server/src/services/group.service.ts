import prisma from "../lib/prisma.js";

interface CreateGroupInput {
  name: string;
  description?: string;
}

export async function createGroup(
  userId: string,
  data: CreateGroupInput,
) {
  return prisma.group.create({
    data: {
      name: data.name,
      description: data.description,
      createdById: userId,
      members: {
        create: {
          userId,
          role: "ADMIN",
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });
}

export async function getUserGroups(userId: string) {
  return prisma.group.findMany({
    where: {
      members: {
        some: {
          userId,
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
      _count: {
        select: {
          expenses: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function getGroupById(
  groupId: string,
  userId: string,
) {
  return prisma.group.findFirst({
    where: {
      id: groupId,
      members: {
        some: {
          userId,
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
      expenses: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });
}

export async function addGroupMember(
  groupId: string,
  requesterId: string,
  email: string,
) {
  // 1. Check whether requester is an ADMIN of this group.
  const requesterMembership = await prisma.groupMember.findUnique({
    where: {
      groupId_userId: {
        groupId,
        userId: requesterId,
      },
    },
  });

  if (!requesterMembership || requesterMembership.role !== "ADMIN") {
    throw new Error("Only group admins can add members");
  }

  // 2. Find the user by email.
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user || !user.emailVerifiedAt) {
    throw new Error("Verified user not found");
  }

  // 3. Add the user to the group.
  return prisma.groupMember.create({
    data: {
      groupId,
      userId: user.id,
      role: "MEMBER",
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}