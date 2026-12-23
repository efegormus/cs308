import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import final_demo


class FinalDemoTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.config = dict(host='127.0.0.1', port=3306, database='isolated_demo', user='demo', password='local', dataRoot=str(self.root/'state'))

    def test_live_database_names_are_refused(self):
        for name in ['onlinestore','shared','demo;DROP TABLE Users','onlinestore_restore']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                final_demo.isolated(dict(self.config,database=name))

    def test_first_setup_requires_explicit_initialize(self):
        with self.assertRaises(ValueError): final_demo.claim(self.config)
        self.assertFalse(Path(self.config['dataRoot']).exists())

    def test_initial_setup_does_not_adopt_existing_private_state(self):
        state=Path(self.config['dataRoot']); state.mkdir(); (state/'keys.json').write_text('existing')
        with self.assertRaises(ValueError): final_demo.claim(self.config,True)
        self.assertEqual('existing',(state/'keys.json').read_text())

    def test_owned_marker_must_match_database_and_host(self):
        state=Path(self.config['dataRoot']);state.mkdir()
        identity={key:self.config[key] for key in ('host','port','database')}
        (state/'final-demo.json').write_text(json.dumps(identity))
        final_demo.claim(self.config)
        with self.assertRaises(ValueError): final_demo.claim(dict(self.config,database='other_demo'))
        with self.assertRaises(ValueError): final_demo.claim(dict(self.config,port=3307))

    def test_unsafe_release_location_is_refused_before_initialization(self):
        with patch.object(final_demo,'claim') as claim:
            with self.assertRaises(ValueError): final_demo.prepare(self.config,self.root,True)
            claim.assert_not_called()

    def test_missing_owned_marker_never_gets_written_without_initialize(self):
        state=Path(self.config['dataRoot']);state.mkdir()
        with self.assertRaises(ValueError): final_demo.claim(self.config)
        self.assertEqual([],list(state.iterdir()))


if __name__=='__main__':unittest.main()
