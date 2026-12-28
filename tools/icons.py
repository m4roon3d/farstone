"""Writes src/1a-icons.js from Google's Material Symbols (rounded, weight 400), which are open under the Apache License 2.0.

usage: python3 tools/icons.py FOLDER      after: npm pack @material-symbols/svg-400 && tar xzf material-symbols-svg-400-*.tgz
FOLDER is package/rounded. Only our own names are used in the app: change an icon here, never in the views.
"""
import json, pathlib, re, sys
ICONS = dict(
    # places, filled because they sit on colour
    food='restaurant-fill', cafe='local_cafe-fill', bar='local_bar-fill', shop='local_mall-fill', health='local_hospital-fill', transit='train-fill', stay='hotel-fill', fuel='local_gas_station-fill', parking='local_parking-fill', money='currency_rupee-fill', culture='museum-fill', worship='folded_hands', green='park-fill', civic='apartment-fill', ev='ev_station-fill', wc='wc-fill', meds='local_pharmacy-fill', cart='shopping_cart-fill', cover='umbrella-fill',
    search='search', close='close', back='arrow_back', locate='my_location', layers='layers', route='directions-fill', home='home', work='work', save='bookmark', saved='bookmark-fill', star='star', rated='star-fill', clock='schedule', share='share', reach='target',
    car='directions_car-fill', moto='two_wheeler', bike='directions_bike', walk='directions_walk', auto='electric_rickshaw-fill', bus='directions_bus-fill', rail='train-fill',
    plus='add', swap='swap_vert', phone='call', web='language', pin='location_on', mic='mic', padlock='lock', voice='volume_up-fill', mute='volume_off-fill', hud='windshield_defrost_front', list='format_list_bulleted', ruler='straighten', cruise='navigation', play='navigation-fill', night='dark_mode', paint='palette', gear='settings', sync='sync', down='download', trash='delete', copy='content_copy', eye='streetview', photo='photo_camera', post='mail', trips='history', sos='emergency-fill',
    signal='traffic', camera='speed_camera', toll='toll', pothole='warning', water='flood', closed='block', police='local_police', crash='car_crash', jam='traffic_jam', rough='unpaved_road', over='flyover', under='road', narrow='fit_width',
    rain='rainy', sun='sunny', cloud='cloud', chat='forum-fill', send='send-fill',
    # music on drives
    music='music_note-fill', pause='pause-fill', next='skip_next-fill', prev='skip_previous-fill')
OWN = dict(bump='M110-250q-13 0-21.500-8.500T80-280q0-13 8.500-21.500T110-310h90q12-82 95-126t185-44q102 0 185 44t95 126h90q13 0 21.500 8.500T880-280q0 13-8.500 21.500T850-250H110Z')

def main():
    src = pathlib.Path(sys.argv[1]); out = {}
    for k, n in ICONS.items():
        s = (src / f'{n}.svg').read_text(); assert 'viewBox="0 -960 960 960"' in s, n
        out[k] = ''.join(re.findall(r'<path d="([^"]+)"', s)); assert out[k], n
    out |= OWN
    lines = ',\n  '.join(f"{k}:'{d}'" for k, d in out.items())
    (pathlib.Path(__file__).parent.parent / 'src/1a-icons.js').write_text(f"/* Icons from Google's Material Symbols, Apache License 2.0, made by tools/icons.py. Drawn in a box of 960, filled */\nconst G = {{\n  {lines}\n}};\n")
    print(len(out), 'icons,', sum(map(len, out.values())) // 1024, 'KB')
if __name__ == '__main__': main()
