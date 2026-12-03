"""Use the unchanged Nextcloud media worker inside its existing test image."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile

MEDIA = Path('/work/talk-media')
sys.path.insert(0, str(MEDIA))


def main():
    selected = os.environ['PARLWIN_TALK_CASE']
    if selected not in ('janus', 'talk', 'talk-relay', 'turn-udp', 'turn-tcp', 'turn-authentication'):
        raise ValueError('The integration case must select Janus, Talk or a TURN transport check')
    expected = json.loads(os.environ['PARLWIN_TALK_SOURCE_HASHES'])
    observed = {}
    names = ('worker.py', 'janus_client.js') + (('talk_transport.py',) if selected.startswith('turn-') else ())
    for name in names:
        source = MEDIA / name
        if source.is_symlink() or not source.is_file():
            raise ValueError('The media worker must be a regular image file: ' + name)
        observed[name] = hashlib.sha256(source.read_bytes()).hexdigest()
        if observed[name] != expected.get(name):
            raise ValueError('The actual media worker differs from its prepared source: ' + name)
    print(json.dumps({'image': os.environ['PARLWIN_TALK_IMAGE_ID'],
                      'sources': observed, 'case': selected}), flush=True)
    turn_methods = {
        'turn-udp': 'test_udp_allocation_relays_payload_in_both_directions',
        'turn-tcp': 'test_tcp_allocation_relays_payload_in_both_directions',
        'turn-authentication': 'test_wrong_credentials_cannot_allocate_a_relay',
    }
    if selected in turn_methods:
        import unittest
        from talk_transport import TurnTransport
        result = unittest.TestResult()
        TurnTransport(turn_methods[selected]).run(result)
        errors = [error for _, error in result.errors + result.failures]
        errors.extend('Skipped TURN check: ' + reason for _, reason in result.skipped)
        if result.testsRun != 1 or errors:
            secret = os.environ.get('TURN_TEST_SHARED_SECRET', '')
            diagnostic = '\n'.join(errors) or 'The canonical TURN check returned no executed test'
            if secret:
                diagnostic = diagnostic.replace(secret, '[synthetic credential]')
            print(json.dumps({'case': selected, 'passed': False, 'error': diagnostic}), file=sys.stderr, flush=True)
            raise SystemExit(1)
        print(json.dumps({'case': selected, 'passed': True, 'tests': result.testsRun}), flush=True)
        return
    from worker import BrowserWorker, fixture_from, sync_playwright
    fixture = {
        'isolated': True, 'owner': os.environ['PARLWIN_TALK_OWNER'],
        'compose_project': os.environ['COMPOSE_PROJECT_NAME'],
        'nc_url': 'http://nextcloud-nginx:8080',
        'admin_user': 'admin', 'admin_password': os.environ['PARLWIN_TALK_ADMIN_PASSWORD'],
        'janus_url': 'ws://janus:8188',
        'janus_ips': json.loads(os.environ['PARLWIN_TALK_JANUS_IPS']),
        'output_directory': '/tmp/parlwin-talk-results', 'timeout_ms': 120000,
    }
    with tempfile.TemporaryDirectory(prefix='parlwin-talk-') as temporary:
        definition = Path(temporary) / 'fixture.json'
        definition.write_text(json.dumps(fixture))
        definition.chmod(0o600)
        validated = fixture_from(definition)
        with sync_playwright() as playwright:
            worker = BrowserWorker(validated, playwright)
            try:
                measurement = worker.talk(relay=True) if selected == 'talk-relay' else getattr(worker, selected)()
                talk = selected in ('talk', 'talk-relay')
                participants = measurement.get('participants', []) if talk else [measurement]
                if len(participants) != (2 if talk else 1):
                    raise ValueError('The actual media journey returned incomplete participant results')
                for participant in participants:
                    if not all(isinstance(participant.get(name), (int, float)) and participant[name] > 0
                               for name in ('sentBytes', 'receivedBytes', 'receivedSamples', 'audioEnergy')):
                        raise ValueError('The actual media journey returned no decoded non-silent audio')
                    if talk and not participant.get('remoteAddresses'):
                        raise ValueError('The actual Talk result identifies no Janus ICE address')
                    if selected == 'talk-relay' and (not participant.get('localCandidateTypes') or set(participant['localCandidateTypes']) != {'relay'}):
                        raise ValueError('Both Talk participants must select actual TURN relay candidates')
                if talk and measurement.get('authenticatedMediaHandshakes') != 2:
                    raise ValueError('Both actual Talk participants must authenticate with MCU support')
                if selected == 'talk-relay' and measurement.get('relayRequired') is not True:
                    raise ValueError('The actual Talk journey did not force its ICE relay policy')
            except Exception as error:
                print(json.dumps({'case': selected, 'passed': False,
                                  'error': worker.redact(type(error).__name__ + ': ' + str(error))}),
                      file=sys.stderr, flush=True)
                raise SystemExit(1)
            finally:
                worker.close()
            print(json.dumps({'case': selected, 'passed': True, 'measurement': measurement}), flush=True)


if __name__ == '__main__':
    main()
