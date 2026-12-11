'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const migrationSql = fs.readFileSync(path.join(rootDir, 'migration_vendor_contacts.sql'), 'utf8');

// 1. SQL migration: UUID PK, unique identity index, explicit anon/PUBLIC revoke, strict RLS
assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS public\.vendor_contacts/i);
assert.match(migrationSql, /id UUID PRIMARY KEY DEFAULT gen_random_uuid\(\)/i);
assert.match(migrationSql, /uq_vendor_contacts_identity/i);
assert.match(migrationSql, /ENABLE ROW LEVEL SECURITY/i);
assert.match(migrationSql, /REVOKE ALL ON TABLE public\.vendor_contacts FROM PUBLIC, anon;/i);
assert.match(migrationSql, /REVOKE ALL ON FUNCTION public\.fn_update_vendor_contacts_timestamp\(\) FROM PUBLIC, anon;/i);
assert.match(migrationSql, /vendor_contacts_select_authenticated[\s\S]*?account_status[\s\S]*?'active'/i);
assert.match(migrationSql, /vendor_contacts_insert_authenticated[\s\S]*?created_by IS NULL OR created_by = \(SELECT auth\.uid\(\)\)/i);
assert.match(migrationSql, /vendor_contacts_update_authenticated/i);
assert.match(migrationSql, /vendor_contacts_delete_authenticated/i);
assert.doesNotMatch(migrationSql, /FOR SELECT TO authenticated\s+USING\s*\(\s*true\s*\)/i, 'SELECT policy must not allow unrestricted authenticated read');
assert.doesNotMatch(migrationSql, /GRANT .* TO .*anon/i, 'anon must never receive grants on vendor_contacts');

// 2. Pre-login localStorage wipeout protection & dedicated lightweight cache
assert.match(app, /this\._isTemporaryUnauthState = true;\s*this\.loadMockData\(\{ persist: false \}\);/);
assert.match(app, /if \(!this\.demoMode && !this\._isTemporaryUnauthState\)/);
assert.match(app, /loadMockData\(options = \{\}\)[\s\S]*?preservedVendorContacts/);
assert.match(app, /if \(persist !== false && !this\._isTemporaryUnauthState\) \{\s*this\.saveState\(\);\s*\}/);
assert.match(app, /this\._isTemporaryUnauthState = false;\s*await this\.checkAuth\(\);\s*await this\.loadState\(\);/);
assert.match(app, /persistLocalVendorContactsCache\(contacts\)/);
assert.match(app, /aether_pms_vendor_contacts_v1/);
assert.match(app, /readLocalVendorContactsFromAllSources\(parsedLocalState = null\)/);

// 3. Supabase load, localStorage backup, deterministic UUID conversion, deduped migration, and empty-DB preservation
assert.match(app, /this\.supabase\s*\.from\('vendor_contacts'\)\s*\.select\('\*'\)/);
assert.match(app, /backupLocalVendorContacts\(localContacts\)/);
assert.match(app, /aether_pms_vendor_contacts_backup_v1/);
assert.match(app, /deterministicUuidFromSeed\(seedStr\)/);
assert.match(app, /toVendorContactUuid\(vendorOrId\)/);
assert.match(app, /migrateLocalVendorContactsToSupabase\(localContacts, dbContacts = \[\]\)/);
assert.match(app, /dbMappedVendors\.length === 0 && localVendorContacts\.length > 0 && !migrationMeta\.allDeletedByUser/);

// 4. syncDb handles upsert, bulk upsert, single delete, bulk delete and re-throws errors
assert.match(app, /case 'vendor_contact_upsert':[\s\S]*?\.from\('vendor_contacts'\)\s*\.upsert\(dbVendor, \{ onConflict: 'id' \}\)\s*\.select\('\*'\)\s*\.single\(\)/);
assert.match(app, /case 'vendor_contact_bulk_upsert':[\s\S]*?\.from\('vendor_contacts'\)\s*\.upsert\(dbVendors, \{ onConflict: 'id' \}\)/);
assert.match(app, /case 'vendor_contact_delete':[\s\S]*?resolveVendorContactDbUuid\(data\)[\s\S]*?\.from\('vendor_contacts'\)\s*\.delete\(\)\s*\.eq\('id', resolvedDeleteId\)/);
assert.match(app, /case 'vendor_contact_delete_many':[\s\S]*?resolveVendorContactDbUuid\(id\)[\s\S]*?\.from\('vendor_contacts'\)\s*\.delete\(\)\s*\.in\('id', validIds\)/);
assert.match(app, /type\.startsWith\('vendor_contact_'\)\) \{\s*throw e;\s*\}/);

// 5. All 5 CRUD/Excel handlers call saveState with explicit sync types and roll back on error
assert.match(app, /async saveVendorContact\(\)[\s\S]*?await this\.saveState\('vendor_contact_upsert', dataObj\);[\s\S]*?this\.closeVendorContactModal\(\);/);
assert.match(app, /async saveVendorContact\(\)[\s\S]*?catch \(err\) \{\s*this\.state\.vendorContacts = prevVendors;/);
assert.match(app, /async deleteVendorContact\(id\)[\s\S]*?await this\.saveState\('vendor_contact_delete', id\);[\s\S]*?catch \(err\) \{\s*this\.state\.vendorContacts = prevVendors;/);
assert.match(app, /async deleteSelectedVendorContacts\(\)[\s\S]*?await this\.saveState\('vendor_contact_delete_many', ids\);[\s\S]*?catch \(err\) \{\s*this\.state\.vendorContacts = prevVendors;/);
assert.match(app, /uploadVendorContactsExcel\(input\)[\s\S]*?await this\.saveState\('vendor_contact_bulk_upsert', newRecords\);[\s\S]*?catch \(dbErr\) \{\s*this\.state\.vendorContacts = prevVendors;/);

console.log('PASS: vendor contacts SQL security, pre-login wipeout protection, localStorage backup/UUID migration, empty-DB preservation, and CRUD rollback verified.');
