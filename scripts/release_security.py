"""Public-file inspection. Never prints matched values or saves recognized OCR text."""
from pathlib import Path
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import zlib

TEXT = {'.ts', '.tsx', '.js', '.mjs', '.json', '.md', '.txt', '.log', '.py', '.ps1', '.css', '.sol', '.html', '.svg', '.yml', '.yaml', '.toml', '.puml', '.patch', '.example'}
RULES = {
    'private-key-block': r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    'private-key-assignment': r'(?i)(?:private[_ -]?key)\s*["\x27]?\s*[:=]\s*["\x27]?(?:0x)?[a-f0-9]{64}(?![a-f0-9])',
    'credential-assignment': r'(?i)"(?:password|secretRecoveryPhrase|secretRecoveryPhraseForLocalTestOnly|mnemonic|seedPhrase|privateKey|access_token|refresh_token)"\s*:\s*"(?!\[|REDACTED|HIDDEN|NOT |<|\*)[^"\r\n]{8,}"',
    'provider-token': r'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{32,})\b',
    'npm-auth': r'(?i)(?:_authToken|_auth)\s*=\s*(?!\$\{)[A-Za-z0-9_./+=-]{12,}',
    'mongodb-password': r'(?i)mongodb(?:\+srv)?://[^\s/:"\x27]+:[^\s/@"\x27]+@',
    'session-or-bearer': r'(?i)(?:authorization\s*[:=]\s*["\x27]?Bearer\s+[A-Za-z0-9_.-]{30,}|(?:set-cookie|cookie)\s*[:=]\s*["\x27]?(?:session|token|jwt|sid)=[A-Za-z0-9_.%-]{24,})',
}


def english_words(root):
    command = ['node', '--input-type=module', '-e', "import {wordlists} from 'ethers';console.log(JSON.stringify(Array.from({length:2048},(_,i)=>wordlists.en.getWord(i))))"]
    result = subprocess.run(command, cwd=root, capture_output=True, text=True)
    return {word: index for index, word in enumerate(json.loads(result.stdout))} if result.returncode == 0 else {}


def mnemonic_present(text, words):
    run = []
    for token in re.findall('[a-z]+', text.lower()):
        if token not in words:
            run.clear()
            continue
        run.append(words[token])
        run = run[-24:]
        for count in [12, 15, 18, 21, 24]:
            if len(run) < count:
                continue
            bits = ''.join(f'{value:011b}' for value in run[-count:])
            size = count // 3
            entropy = int(bits[:-size], 2).to_bytes((len(bits) - size) // 8, 'big')
            checksum = f'{int.from_bytes(hashlib.sha256(entropy).digest(), "big"):0256b}'[:size]
            if checksum == bits[-size:]:
                return True
    return False


def text_findings(text, words):
    result = [name for name, rule in RULES.items() if re.search(rule, text)]
    if words and mnemonic_present(text, words):
        result.append('checksum-valid-bip39')
    return result


def validate_png(data):
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Bad PNG signature')
    position, kinds, compressed = 8, [], []
    while position < len(data):
        size = struct.unpack('>I', data[position:position + 4])[0]
        kind, payload = data[position + 4:position + 8], data[position + 8:position + 8 + size]
        crc = struct.unpack('>I', data[position + 8 + size:position + 12 + size])[0]
        if zlib.crc32(kind + payload) & 0xffffffff != crc:
            raise ValueError('Bad PNG CRC')
        kinds.append(kind)
        if kind == b'IDAT':
            compressed.append(payload)
        position += size + 12
    if not kinds or kinds[0] != b'IHDR' or kinds[-1] != b'IEND' or position != len(data):
        raise ValueError('Incomplete PNG')
    zlib.decompress(b''.join(compressed))


def scan(files, root, ocr=False, cache=None):
    words, cache = english_words(root), cache if cache is not None else {}
    findings, images, text_count = [], [], 0
    for name, path in sorted(files.items()):
        data = path.read_bytes()
        if path.suffix.lower() in TEXT or path.name == '.npmrc':
            text_count += 1
            findings += [{'path': name, 'rule': rule} for rule in text_findings(data.decode('utf-8-sig', errors='replace'), words)]
        if path.suffix == '.json':
            json.loads(data.decode('utf-8-sig'))
        if path.suffix.lower() == '.png':
            validate_png(data)
            images.append((name, path, hashlib.sha256(data).hexdigest()))
    executable = shutil.which('tesseract') or str(Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Tesseract-OCR/tesseract.exe')
    if ocr and not Path(executable).is_file():
        raise RuntimeError('OCR requested but Tesseract is unavailable')

    def inspect(item):
        name, path, digest = item
        if digest not in cache:
            result = subprocess.run([executable, str(path), 'stdout', '-l', 'eng', '--psm', '11'], capture_output=True,
                                    timeout=90, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
            if result.returncode != 0:
                raise RuntimeError('OCR failed: ' + name)
            cache[digest] = text_findings(result.stdout.decode('utf-8', errors='replace'), words)
        return [{'path': name, 'rule': 'OCR:' + rule} for rule in cache[digest]]

    if ocr:
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            for index, result in enumerate(executor.map(inspect, images), 1):
                findings += result
                if index % 30 == 0:
                    print(json.dumps({'phase': 'OCR', 'imagesChecked': index, 'total': len(images)}), flush=True)
    return {'passed': not findings, 'textFiles': text_count, 'pngValidated': len(images), 'pngOCRScanned': len(images) if ocr else 0,
            'englishBIP39ChecksumScanned': bool(words), 'findings': findings, 'rawOCRSaved': False, 'rules': list(RULES),
            'limitation': 'Contextual patterns, English BIP39 checksum and optional English OCR; no finding is not a mathematical guarantee for arbitrary/obscured secrets.'}
