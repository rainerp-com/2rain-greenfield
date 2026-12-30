const STAFF_MANAGE_PERMISSION = 'northstar.runtime:permission.staff_company_manage';
const STAFF_ROLE_KEY = /^staff-business:([a-z][a-z0-9-]{0,63}):([0-9a-f-]{36})$/u;
export async function readGuideAudience(client, context) {
    const { rows } = await client.query(`SELECT role.role_key, role.role_id::text AS role_id, permission_grant.permission_id
       FROM platform.current_policy_memberships AS membership
       JOIN platform.current_policy_roles AS role
         ON role.tenant_id = membership.tenant_id
        AND role.environment_id = membership.environment_id
        AND role.role_id = membership.role_id
        AND role.revoked_at IS NULL
       LEFT JOIN platform.current_policy_permission_grants AS permission_grant
         ON permission_grant.tenant_id = role.tenant_id
        AND permission_grant.environment_id = role.environment_id
        AND permission_grant.role_id = role.role_id
        AND permission_grant.revoked_at IS NULL
      WHERE membership.tenant_id = $1
        AND membership.environment_id = $2
        AND membership.principal_id = $3
        AND membership.revoked_at IS NULL`, [context.tenantId, context.environmentId, context.principalId]);
    const held = new Map();
    const granted = new Set();
    let managesStaff = false;
    for (const row of rows) {
        const staff = STAFF_ROLE_KEY.exec(row.role_key);
        if (staff && staff[2] === row.role_id)
            held.set(row.role_id, { roleKey: staff[1], version: staff[2] });
        if (row.role_key === 'staff-owner')
            managesStaff = true;
        if (row.permission_id === null)
            continue;
        granted.add(row.permission_id);
        if (row.permission_id === STAFF_MANAGE_PERMISSION)
            managesStaff = true;
    }
    return Object.freeze({
        heldRoles: Object.freeze([...held.values()]),
        managesStaff,
        grantedPermissionIds: granted,
    });
}
