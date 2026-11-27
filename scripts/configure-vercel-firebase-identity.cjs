// Review-only by default. --apply creates the narrowly scoped runtime identity.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { writeFileSync } = require('node:fs');
const repo = createRequire(resolve('package.json'));
const projectId = 'activa-444220';
const poolId = 'activa-vercel';
const providerId = 'aktiva';
const accountId = 'activa-vercel-api';
const roleId = 'activaVercelApi';
const subjects = ['production', 'preview'].map(environment => `owner:alexr412s-projects:project:aktiva:environment:${environment}`);
const permissions = ['datastore.databases.get', 'datastore.entities.get', 'datastore.entities.list', 'datastore.entities.create', 'datastore.entities.update', 'firebaseauth.users.get'];

(async () => {
  const account = repo('firebase-tools/lib/auth').getProjectDefaultAccount(process.cwd());
  if (!account) throw new Error('Existing Firebase CLI login required.');
  process.env.GOOGLE_APPLICATION_CREDENTIALS = await repo('firebase-tools/lib/defaultCredentials').getCredentialPathAsync(account);
  const client = await new (repo('google-auth-library').GoogleAuth)({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
  const request = async (url, method = 'GET', data) => (await client.request({ url, method, data })).data;
  const optional = async url => { try { return await request(url); } catch (e) { if (e.response?.status === 404) return null; throw e; } };
  const project = await request(`https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`);
  const number = project.name.split('/')[1];
  const root = `projects/${number}/locations/global/workloadIdentityPools/${poolId}`;
  const serviceAccount = `${accountId}@${projectId}.iam.gserviceaccount.com`;
  const role = `projects/${projectId}/roles/${roleId}`;
  const plan = { projectId, projectNumber: number, serviceAccount, audience: `//iam.googleapis.com/${root}/providers/${providerId}`, issuer: 'https://oidc.vercel.com/alexr412s-projects', allowedAudience: 'https://vercel.com/alexr412s-projects', subjects, permissions, privateKeysCreated: false };
  console.log(JSON.stringify(plan, null, 2));
  if (!process.argv.includes('--apply')) return;
  // Token exchange and service-account impersonation are required by this identity.
  for (const service of ['sts.googleapis.com', 'iamcredentials.googleapis.com']) {
    const url = `https://serviceusage.googleapis.com/v1/projects/${number}/services/${service}`;
    if ((await request(url)).state !== 'ENABLED') {
      let op = await request(`${url}:enable`, 'POST', {});
      while (op?.name && !op.done) {
        await new Promise(r => setTimeout(r, 1500));
        op = await request(`https://serviceusage.googleapis.com/v1/${op.name}`);
      }
      if (op?.error) throw new Error(JSON.stringify(op.error));
    }
  }
  // Await each creation; never replace unrelated providers, roles or IAM bindings.
  const operation = async op => {
    while (op?.name && !op.done) {
      await new Promise(r => setTimeout(r, 1500));
      op = await request(`https://iam.googleapis.com/v1/${op.name}`);
    }
    if (op?.error) throw new Error(JSON.stringify(op.error));
  };
  const poolUrl = `https://iam.googleapis.com/v1/${root}`;
  if (!await optional(poolUrl)) await operation(await request(`https://iam.googleapis.com/v1/projects/${number}/locations/global/workloadIdentityPools?workloadIdentityPoolId=${poolId}`, 'POST', { displayName: 'Activa Vercel API', description: 'Short-lived identities restricted to the Activa Vercel project.' }));
  const providerUrl = `${poolUrl}/providers/${providerId}`;
  const provider = { displayName: 'Aktiva', attributeMapping: { 'google.subject': 'assertion.sub' }, attributeCondition: `assertion.sub in ${JSON.stringify(subjects)}`, oidc: { issuerUri: plan.issuer, allowedAudiences: [plan.allowedAudience] } };
  const existingProvider = await optional(providerUrl);
  if (!existingProvider) await operation(await request(`${poolUrl}/providers?workloadIdentityPoolProviderId=${providerId}`, 'POST', provider));
  else if (existingProvider.oidc?.issuerUri !== provider.oidc.issuerUri || existingProvider.attributeCondition !== provider.attributeCondition) throw new Error('Existing provider differs from reviewed plan; refusing to broaden it.');
  const saUrl = `https://iam.googleapis.com/v1/projects/${projectId}/serviceAccounts/${serviceAccount}`;
  if (!await optional(saUrl)) await request(`https://iam.googleapis.com/v1/projects/${projectId}/serviceAccounts`, 'POST', { accountId, serviceAccount: { displayName: 'Activa Vercel API', description: 'Firebase token revocation checks, API cache and rate limits. No administration or deletion permissions.' } });
  const roleUrl = `https://iam.googleapis.com/v1/${role}`;
  const existingRole = await optional(roleUrl);
  if (!existingRole) await request(`https://iam.googleapis.com/v1/projects/${projectId}/roles`, 'POST', { roleId, role: { title: 'Activa Vercel API', description: 'Read Firebase sign-in status; read/write Firestore API counters and cache.', stage: 'GA', includedPermissions: permissions } });
  else if (JSON.stringify([...existingRole.includedPermissions].sort()) !== JSON.stringify([...permissions].sort())) throw new Error('Existing role differs; refusing to alter it.');
  const projectPolicyUrl = `https://cloudresourcemanager.googleapis.com/v1/projects/${projectId}`;
  const policy = await request(`${projectPolicyUrl}:getIamPolicy`, 'POST', { options: { requestedPolicyVersion: 3 } });
  policy.bindings ||= [];
  const member = `serviceAccount:${serviceAccount}`;
  const binding = policy.bindings.find(b => b.role === role && !b.condition);
  if (!binding?.members.includes(member)) {
    if (binding) binding.members.push(member); else policy.bindings.push({ role, members: [member] });
    await request(`${projectPolicyUrl}:setIamPolicy`, 'POST', { policy });
  }
  const saPolicy = await request(`${saUrl}:getIamPolicy`, 'POST', { options: { requestedPolicyVersion: 3 } });
  saPolicy.bindings ||= [];
  let identityBinding = saPolicy.bindings.find(b => b.role === 'roles/iam.workloadIdentityUser' && !b.condition);
  if (!identityBinding) { identityBinding = { role: 'roles/iam.workloadIdentityUser', members: [] }; saPolicy.bindings.push(identityBinding); }
  let changed = false;
  for (const subject of subjects) {
    const principal = `principal://iam.googleapis.com/${root}/subject/${subject}`;
    if (!identityBinding.members.includes(principal)) { identityBinding.members.push(principal); changed = true; }
  }
  if (changed) await request(`${saUrl}:setIamPolicy`, 'POST', { policy: saPolicy });
  const finalProvider = await request(providerUrl);
  const finalRole = await request(roleUrl);
  const keys = await request(`${saUrl}/keys?keyTypes=USER_MANAGED`);
  if (keys.keys?.length) throw new Error('Unexpected user-managed key on this runtime identity.');
  const evidence = { ...plan, providerCondition: finalProvider.attributeCondition, actualPermissions: finalRole.includedPermissions, userManagedKeys: 0, verifiedAt: new Date().toISOString() };
  writeFileSync(resolve('../tmp/vercel-firebase-identity.json'), JSON.stringify(evidence, null, 2));
  console.log('Runtime identity configured and verified; zero private keys created.');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
