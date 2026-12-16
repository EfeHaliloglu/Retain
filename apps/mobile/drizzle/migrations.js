import journal from './meta/_journal.json';
import m0000 from './0000_init.sql';
import m0001 from './0001_upload_tasks.sql';
import m0002 from './0002_photos_notes.sql';
import m0003 from './0003_drop_old_fsrs.sql';
import m0004 from './0004_fsrs_json.sql';
import m0005 from './0005_search_fts.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005
    }
  }
  