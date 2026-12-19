/**
 * Change the section (batch) coordinator and reset that person's login.
 * Only the batch_coordinators row and the new coordinator's login change.
 * The previous coordinator keeps their supervisor login and teams.
 *
 * Usage:
 *   npx tsx scripts/change-batch-coordinator.ts --dry-run
 *   npx tsx scripts/change-batch-coordinator.ts
 */

import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const DEFAULT_PASSWORD = process.env.TEACHER_DEFAULT_PASSWORD ?? 'Portal@2026'

const BATCH_ID = 'B'
const OLD_NAME = 'Dr.P.Neelaveni'
const NEW_NAME = 'Mrs.M.Madhurani'
const NEW_EMAIL = 'madhurani.m@rajalakshmi.edu.in'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error('Missing SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY')
    process.exit(1)
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const tag = dryRun ? '[dry-run] ' : ''

  const { data: row, error: rowErr } = await supabase
    .from('batch_coordinators')
    .select('batch_id, supervisor_name')
    .eq('batch_id', BATCH_ID)
    .maybeSingle()
  if (rowErr) throw rowErr
  console.log(`Current batch ${BATCH_ID} coordinator: ${row?.supervisor_name ?? '(none)'}`)
  if (row && row.supervisor_name !== OLD_NAME && row.supervisor_name !== NEW_NAME) {
    console.error(`Unexpected coordinator "${row.supervisor_name}" — stopping.`)
    process.exit(1)
  }

  // Find the new coordinator's existing auth account (by email, or by profile name).
  const users: { id: string; email?: string }[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    users.push(...data.users.map((u) => ({ id: u.id, email: u.email })))
    if (data.users.length < 1000) break
  }
  const { data: profs, error: profErr } = await supabase
    .from('profiles')
    .select('id, role, full_name, supervisor_name')
    .or(`supervisor_name.eq.${NEW_NAME},full_name.eq.${NEW_NAME}`)
  if (profErr) throw profErr

  const byEmail = users.find((u) => u.email?.toLowerCase() === NEW_EMAIL)
  const byProfile = (profs ?? []).find((p) => p.role === 'teacher')
  const existingId = byEmail?.id ?? byProfile?.id
  const oldEmail = users.find((u) => u.id === byProfile?.id)?.email
  console.log(
    existingId
      ? `Existing account for ${NEW_NAME}: ${oldEmail ?? NEW_EMAIL} → will be set to ${NEW_EMAIL}`
      : `No existing account for ${NEW_NAME} — will create ${NEW_EMAIL}`,
  )
  if (byEmail && byProfile && byEmail.id !== byProfile.id) {
    console.error('The new email belongs to a different account than the Madhurani profile — stopping.')
    process.exit(1)
  }

  if (dryRun) {
    console.log(`${tag}Would set batch ${BATCH_ID} coordinator to ${NEW_NAME}; ${OLD_NAME} is left untouched.`)
    return
  }

  let userId = existingId
  if (userId) {
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      email: NEW_EMAIL,
      password: DEFAULT_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: NEW_NAME },
    })
    if (error) throw error
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email: NEW_EMAIL,
      password: DEFAULT_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: NEW_NAME },
    })
    if (error || !data.user) throw error ?? new Error('createUser failed')
    userId = data.user.id
  }

  const { error: upsertErr } = await supabase.from('profiles').upsert({
    id: userId,
    role: 'teacher',
    full_name: NEW_NAME,
    supervisor_name: NEW_NAME,
    reg_no: null,
  })
  if (upsertErr) throw upsertErr

  const { error: updErr } = await supabase
    .from('batch_coordinators')
    .update({ supervisor_name: NEW_NAME })
    .eq('batch_id', BATCH_ID)
  if (updErr) throw updErr

  const { data: after } = await supabase
    .from('batch_coordinators')
    .select('batch_id, supervisor_name')
    .order('batch_id')
  console.log('Done. Coordinators now:', JSON.stringify(after))
  console.log(`  Login: ${NEW_EMAIL}  (default faculty password)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
