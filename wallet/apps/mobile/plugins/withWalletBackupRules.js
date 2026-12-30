const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

// Override SecureStore's library resources at app priority. Keep its shared
// preferences allow-list and exclude both stores in every transfer mode.
const rules = `
    <include domain="sharedpref" path="."/>
    <exclude domain="sharedpref" path="SecureStore"/>
    <exclude domain="sharedpref" path="assert_keystore"/>`;
module.exports = config => withDangerousMod(config, ['android', async mod => {
  const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'secure_store_backup_rules.xml'),
    `<full-backup-content>${rules}
</full-backup-content>`);
  await fs.writeFile(path.join(dir, 'secure_store_data_extraction_rules.xml'),
    `<data-extraction-rules>
  <cloud-backup>${rules}
  </cloud-backup>
  <device-transfer>${rules}
  </device-transfer>
</data-extraction-rules>`);
  return mod;
}]);
