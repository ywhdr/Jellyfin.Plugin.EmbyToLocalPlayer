import os
import re
from utils.configs import configs

ALLOWED_PLAYERS = {
    'pot', 'mpv', 'mpve', 'hc', 'be', 'vlc',
    'iina', 'mpvm', 'vlcm', 'linux_mpv', 'linux_vlc', 'flat_mpv',
}
DEFAULT_PLAYLIST_HOSTS = 'local, 127.0, 192.168, 192-168-, example.com:8096, . ,'
_SECTION_RE = re.compile(r'^\s*\[([^\]]+)\]\s*$')
_KV_RE = re.compile(r'^(\s*)([^#;\s][^=]*?)\s*=.*$')


def _to_yes_no(value):
    if isinstance(value, bool):
        return 'yes' if value else 'no'
    text = str(value).strip().lower()
    if text in ('1', 'true', 'yes', 'on'):
        return 'yes'
    if text in ('0', 'false', 'no', 'off'):
        return 'no'
    raise ValueError(f'invalid boolean value: {value}')


def _parse_path_mappings(raw_mappings):
    pairs = []
    if isinstance(raw_mappings, str):
        lines = raw_mappings.splitlines()
        for raw_line in lines:
            line = raw_line.strip()
            if not line or line.startswith('#') or line.startswith(';'):
                continue
            if '=>' in line:
                src, dst = line.split('=>', 1)
            elif '=' in line:
                src, dst = line.split('=', 1)
            else:
                continue
            src, dst = src.strip(), dst.strip()
            if src and dst:
                pairs.append((src, dst))
        return pairs

    if isinstance(raw_mappings, list):
        for item in raw_mappings:
            if isinstance(item, dict):
                src = str(item.get('src', '')).strip()
                dst = str(item.get('dst', '')).strip()
                if src and dst:
                    pairs.append((src, dst))
        return pairs

    raise ValueError('path_mappings must be a string or list')


def _set_section_kv(lines, section_name, key, value):
    current_section = None
    section_start = None
    section_end = len(lines)

    for idx, line in enumerate(lines):
        m_sec = _SECTION_RE.match(line)
        if m_sec:
            sec = m_sec.group(1).strip()
            if current_section == section_name:
                section_end = idx
                break
            current_section = sec
            if sec == section_name:
                section_start = idx
            continue

        if current_section == section_name:
            m_kv = _KV_RE.match(line)
            if m_kv and m_kv.group(2).strip() == key:
                lines[idx] = f'{m_kv.group(1)}{key} = {value}'
                return lines

    if section_start is not None:
        insert_at = section_end
        while insert_at > section_start + 1 and not lines[insert_at - 1].strip():
            insert_at -= 1
        lines.insert(insert_at, f'{key} = {value}')
        return lines

    if lines and lines[-1].strip():
        lines.append('')
    lines.append(f'[{section_name}]')
    lines.append(f'{key} = {value}')
    return lines


def _replace_section_kvs(lines, section_name, pairs_dict):
    new_lines = []
    current_section = None
    section_seen = False
    inserted = False

    def append_kv_block(target):
        for k, v in pairs_dict.items():
            target.append(f'{k} = {v}')

    for line in lines:
        m_sec = _SECTION_RE.match(line)
        if m_sec:
            if current_section == section_name and not inserted:
                append_kv_block(new_lines)
                inserted = True
            current_section = m_sec.group(1).strip()
            if current_section == section_name:
                section_seen = True
            new_lines.append(line)
            continue

        if current_section == section_name and _KV_RE.match(line):
            continue

        new_lines.append(line)

    if current_section == section_name and not inserted:
        append_kv_block(new_lines)
    elif not section_seen:
        if new_lines and new_lines[-1].strip():
            new_lines.append('')
        new_lines.append(f'[{section_name}]')
        append_kv_block(new_lines)

    return new_lines


def apply_sync_config(payload: dict) -> list[str]:
    """Validate whitelisted config fields, persist them to the active INI file, and reload configs."""
    if not isinstance(payload, dict):
        raise ValueError('JSON object required')

    updates = []
    if 'player' in payload:
        player = str(payload['player']).strip()
        if player not in ALLOWED_PLAYERS:
            raise ValueError(f'unsupported player: {player}')
        updates.append(('emby', 'player', player))

    if 'update_progress' in payload:
        updates.append(('emby', 'update_progress', _to_yes_no(payload['update_progress'])))

    if 'fullscreen' in payload:
        updates.append(('emby', 'fullscreen', _to_yes_no(payload['fullscreen'])))

    if 'pretty_title' in payload:
        updates.append(('dev', 'pretty_title', _to_yes_no(payload['pretty_title'])))

    if 'playlist_enabled' in payload:
        enabled = _to_yes_no(payload['playlist_enabled']) == 'yes'
        updates.append(('playlist', 'enable_host', DEFAULT_PLAYLIST_HOSTS if enabled else ''))

    if 'http_sub_auto_next_ep' in payload:
        updates.append(('playlist', 'http_sub_auto_next_ep', _to_yes_no(payload['http_sub_auto_next_ep'])))

    if 'subtitle_priority' in payload:
        sub_prio = str(payload['subtitle_priority']).replace('\r', '').replace('\n', '').strip()
        updates.append(('dev', 'subtitle_priority', sub_prio))

    mappings = None
    if 'path_mappings' in payload:
        mappings = _parse_path_mappings(payload['path_mappings'])

    ini_path = configs.path
    with open(ini_path, 'r', encoding='utf-8-sig') as f:
        lines = f.read().splitlines()

    updated_keys = []
    for sec, key, val in updates:
        lines = _set_section_kv(lines, sec, key, val)
        updated_keys.append(f'{sec}.{key}')

    if mappings is not None:
        src_dict = {f'p{i}': pair[0] for i, pair in enumerate(mappings)}
        dst_dict = {f'p{i}': pair[1] for i, pair in enumerate(mappings)}
        lines = _replace_section_kvs(lines, 'src', src_dict)
        lines = _replace_section_kvs(lines, 'dst', dst_dict)
        updated_keys.append('src/dst')

    tmp_path = f'{ini_path}.tmp'
    with open(tmp_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines) + '\n')
    os.replace(tmp_path, ini_path)

    configs.update()
    return updated_keys
