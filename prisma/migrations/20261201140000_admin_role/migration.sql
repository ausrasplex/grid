-- The Admin role (docs/recently-deleted.md "Admins"): the top built-in role,
-- above Owner. Admins have everything; Owners everything but putting things
-- back from Recently deleted. Every business gets one, and everyone who was
-- an Owner becomes its Admin, so nobody loses anything they could do.
-- Permissions are filled in at start-up (syncSystemRoles).

-- A business that already made its own role called "Admin" keeps it, renamed.
UPDATE "Role" SET "name" = 'Admin (custom)', "updatedAt" = now()
WHERE "systemRole" IS NULL AND "name" = 'Admin';

INSERT INTO "Role" ("id", "companyId", "name", "systemRole", "permissions", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, owner."companyId", 'Admin', 'ADMIN', owner."permissions", now(), now()
FROM "Role" owner
WHERE owner."systemRole" = 'OWNER'
  AND NOT EXISTS (SELECT 1 FROM "Role" existing WHERE existing."companyId" = owner."companyId" AND existing."systemRole" = 'ADMIN');

UPDATE "Membership" membership SET "roleId" = admin."id", "updatedAt" = now()
FROM "Role" owner, "Role" admin
WHERE membership."roleId" = owner."id"
  AND owner."systemRole" = 'OWNER'
  AND admin."companyId" = owner."companyId"
  AND admin."systemRole" = 'ADMIN';
