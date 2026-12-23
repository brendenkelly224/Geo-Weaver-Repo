// Geo Weaver — country table shared by browser and server.
// [iso3, isoNumeric (matches world-atlas feature ids), display name, lat, lon, aliases]
(function (root) {
  const RAW = [
    ["AFG","004","Afghanistan",33.9,67.7,[]],
    ["ALB","008","Albania",41.1,20.0,[]],
    ["DZA","012","Algeria",28.0,2.6,[]],
    ["AND","020","Andorra",42.5,1.5,[]],
    ["AGO","024","Angola",-12.3,17.5,[]],
    ["ATG","028","Antigua and Barbuda",17.1,-61.8,["antigua"]],
    ["ARG","032","Argentina",-38.4,-63.6,[]],
    ["ARM","051","Armenia",40.1,45.0,[]],
    ["AUS","036","Australia",-25.3,133.8,[]],
    ["AUT","040","Austria",47.5,14.6,[]],
    ["AZE","031","Azerbaijan",40.1,47.6,[]],
    ["BHS","044","Bahamas",25.0,-77.4,[]],
    ["BHR","048","Bahrain",26.0,50.6,[]],
    ["BGD","050","Bangladesh",23.7,90.4,[]],
    ["BRB","052","Barbados",13.2,-59.5,[]],
    ["BLR","112","Belarus",53.7,28.0,[]],
    ["BEL","056","Belgium",50.5,4.5,[]],
    ["BLZ","084","Belize",17.2,-88.5,[]],
    ["BEN","204","Benin",9.3,2.3,[]],
    ["BTN","064","Bhutan",27.5,90.4,[]],
    ["BOL","068","Bolivia",-16.3,-63.6,[]],
    ["BIH","070","Bosnia and Herzegovina",43.9,17.7,["bosnia","bosnia herzegovina"]],
    ["BWA","072","Botswana",-22.3,24.7,[]],
    ["BRA","076","Brazil",-14.2,-51.9,["brasil"]],
    ["BRN","096","Brunei",4.5,114.7,["brunei darussalam"]],
    ["BGR","100","Bulgaria",42.7,25.5,[]],
    ["BFA","854","Burkina Faso",12.2,-1.6,["burkina"]],
    ["BDI","108","Burundi",-3.4,29.9,[]],
    ["CPV","132","Cape Verde",16.0,-24.0,["cabo verde"]],
    ["KHM","116","Cambodia",12.6,105.0,[]],
    ["CMR","120","Cameroon",7.4,12.4,[]],
    ["CAN","124","Canada",56.1,-106.3,[]],
    ["CAF","140","Central African Republic",6.6,20.9,["car"]],
    ["TCD","148","Chad",15.5,18.7,[]],
    ["CHL","152","Chile",-35.7,-71.5,[]],
    ["CHN","156","China",35.9,104.2,["peoples republic of china","prc"]],
    ["COL","170","Colombia",4.6,-74.3,["columbia"]],
    ["COM","174","Comoros",-11.9,43.9,[]],
    ["COG","178","Republic of the Congo",-0.7,15.2,["republic of congo","congo brazzaville","congo republic"]],
    ["COD","180","DR Congo",-4.0,21.8,["democratic republic of the congo","democratic republic of congo","drc","dr congo","drcongo","congo kinshasa"]],
    ["CRI","188","Costa Rica",9.7,-83.8,[]],
    ["CIV","384","Ivory Coast",7.5,-5.5,["cote divoire","cote d ivoire"]],
    ["HRV","191","Croatia",45.1,15.2,[]],
    ["CUB","192","Cuba",21.5,-77.8,[]],
    ["CYP","196","Cyprus",35.1,33.4,[]],
    ["CZE","203","Czechia",49.8,15.5,["czech republic","czech"]],
    ["DNK","208","Denmark",56.3,9.5,[]],
    ["DJI","262","Djibouti",11.8,42.6,[]],
    ["DMA","212","Dominica",15.4,-61.4,[]],
    ["DOM","214","Dominican Republic",18.7,-70.2,["dominican rep"]],
    ["ECU","218","Ecuador",-1.8,-78.2,[]],
    ["EGY","818","Egypt",26.8,30.8,[]],
    ["SLV","222","El Salvador",13.8,-88.9,["salvador"]],
    ["GNQ","226","Equatorial Guinea",1.6,10.3,[]],
    ["ERI","232","Eritrea",15.2,39.8,[]],
    ["EST","233","Estonia",58.6,25.0,[]],
    ["SWZ","748","Eswatini",-26.5,31.5,["swaziland"]],
    ["ETH","231","Ethiopia",9.1,40.5,[]],
    ["FJI","242","Fiji",-17.7,178.1,[]],
    ["FIN","246","Finland",61.9,25.7,[]],
    ["FRA","250","France",46.2,2.2,[]],
    ["GAB","266","Gabon",-0.8,11.6,[]],
    ["GMB","270","Gambia",13.4,-15.3,[]],
    ["GEO","268","Georgia",42.3,43.4,[]],
    ["DEU","276","Germany",51.2,10.5,["deutschland"]],
    ["GHA","288","Ghana",7.9,-1.0,[]],
    ["GRC","300","Greece",39.1,21.8,[]],
    ["GRD","308","Grenada",12.1,-61.7,[]],
    ["GTM","320","Guatemala",15.8,-90.2,[]],
    ["GIN","324","Guinea",9.9,-9.7,["guinea conakry"]],
    ["GNB","624","Guinea-Bissau",11.8,-15.2,["guinea bissau"]],
    ["GUY","328","Guyana",4.9,-58.9,[]],
    ["HTI","332","Haiti",19.0,-72.3,[]],
    ["HND","340","Honduras",15.2,-86.2,[]],
    ["HUN","348","Hungary",47.2,19.5,[]],
    ["ISL","352","Iceland",64.96,-19.0,[]],
    ["IND","356","India",20.6,79.0,[]],
    ["IDN","360","Indonesia",-0.8,113.9,[]],
    ["IRN","364","Iran",32.4,53.7,[]],
    ["IRQ","368","Iraq",33.2,43.7,[]],
    ["IRL","372","Ireland",53.4,-8.2,["republic of ireland","eire"]],
    ["ISR","376","Israel",31.0,34.9,[]],
    ["ITA","380","Italy",41.9,12.6,["italia"]],
    ["JAM","388","Jamaica",18.1,-77.3,[]],
    ["JPN","392","Japan",36.2,138.3,["nippon"]],
    ["JOR","400","Jordan",30.6,36.2,[]],
    ["KAZ","398","Kazakhstan",48.0,66.9,[]],
    ["KEN","404","Kenya",0.0,37.9,[]],
    ["KIR","296","Kiribati",1.4,173.0,[]],
    ["PRK","408","North Korea",40.3,127.5,["dprk","democratic peoples republic of korea"]],
    ["KOR","410","South Korea",35.9,127.8,["republic of korea","rok"]],
    ["XKX","","Kosovo",42.6,20.9,[]],
    ["KWT","414","Kuwait",29.3,47.5,[]],
    ["KGZ","417","Kyrgyzstan",41.2,74.8,["kyrgyz republic","kirghizia"]],
    ["LAO","418","Laos",19.9,102.5,["lao"]],
    ["LVA","428","Latvia",56.9,24.6,[]],
    ["LBN","422","Lebanon",33.9,35.9,[]],
    ["LSO","426","Lesotho",-29.6,28.2,[]],
    ["LBR","430","Liberia",6.4,-9.4,[]],
    ["LBY","434","Libya",26.3,17.2,[]],
    ["LIE","438","Liechtenstein",47.2,9.55,[]],
    ["LTU","440","Lithuania",55.2,23.9,[]],
    ["LUX","442","Luxembourg",49.8,6.1,[]],
    ["MDG","450","Madagascar",-18.8,46.9,[]],
    ["MWI","454","Malawi",-13.3,34.3,[]],
    ["MYS","458","Malaysia",4.2,101.98,[]],
    ["MDV","462","Maldives",3.2,73.2,[]],
    ["MLI","466","Mali",17.6,-4.0,[]],
    ["MLT","470","Malta",35.9,14.4,[]],
    ["MHL","584","Marshall Islands",7.1,171.2,[]],
    ["MRT","478","Mauritania",21.0,-10.9,[]],
    ["MUS","480","Mauritius",-20.3,57.6,[]],
    ["MEX","484","Mexico",23.6,-102.6,[]],
    ["FSM","583","Micronesia",6.9,158.2,["federated states of micronesia"]],
    ["MDA","498","Moldova",47.4,28.4,[]],
    ["MCO","492","Monaco",43.7,7.4,[]],
    ["MNG","496","Mongolia",46.9,103.8,[]],
    ["MNE","499","Montenegro",42.7,19.4,[]],
    ["MAR","504","Morocco",31.8,-7.1,[]],
    ["MOZ","508","Mozambique",-18.7,35.5,[]],
    ["MMR","104","Myanmar",21.9,95.96,["burma"]],
    ["NAM","516","Namibia",-22.96,18.5,[]],
    ["NRU","520","Nauru",-0.5,166.9,[]],
    ["NPL","524","Nepal",28.4,84.1,[]],
    ["NLD","528","Netherlands",52.1,5.3,["holland","the netherlands"]],
    ["NZL","554","New Zealand",-40.9,174.9,["aotearoa"]],
    ["NIC","558","Nicaragua",12.9,-85.2,[]],
    ["NER","562","Niger",17.6,8.1,[]],
    ["NGA","566","Nigeria",9.1,8.7,[]],
    ["MKD","807","North Macedonia",41.6,21.7,["macedonia"]],
    ["NOR","578","Norway",60.5,8.5,[]],
    ["OMN","512","Oman",21.5,55.9,[]],
    ["PAK","586","Pakistan",30.4,69.3,[]],
    ["PLW","585","Palau",7.5,134.6,[]],
    ["PSE","275","Palestine",31.9,35.2,["state of palestine","palestinian territories"]],
    ["PAN","591","Panama",8.5,-80.8,[]],
    ["PNG","598","Papua New Guinea",-6.3,143.96,["png"]],
    ["PRY","600","Paraguay",-23.4,-58.4,[]],
    ["PER","604","Peru",-9.2,-75.0,[]],
    ["PHL","608","Philippines",12.9,121.8,["phillipines","philipines"]],
    ["POL","616","Poland",51.9,19.1,[]],
    ["PRT","620","Portugal",39.4,-8.2,[]],
    ["QAT","634","Qatar",25.4,51.2,[]],
    ["ROU","642","Romania",45.9,24.97,[]],
    ["RUS","643","Russia",61.5,105.3,["russian federation"]],
    ["RWA","646","Rwanda",-1.9,29.9,[]],
    ["KNA","659","Saint Kitts and Nevis",17.36,-62.78,["saint kitts","saint kitts nevis"]],
    ["LCA","662","Saint Lucia",13.9,-60.98,[]],
    ["VCT","670","Saint Vincent and the Grenadines",12.98,-61.29,["saint vincent"]],
    ["WSM","882","Samoa",-13.8,-172.1,[]],
    ["SMR","674","San Marino",43.94,12.46,[]],
    ["STP","678","Sao Tome and Principe",0.19,6.6,["sao tome"]],
    ["SAU","682","Saudi Arabia",23.9,45.1,["saudi","ksa"]],
    ["SEN","686","Senegal",14.5,-14.5,[]],
    ["SRB","688","Serbia",44.0,21.0,[]],
    ["SYC","690","Seychelles",-4.7,55.5,[]],
    ["SLE","694","Sierra Leone",8.5,-11.8,[]],
    ["SGP","702","Singapore",1.35,103.8,[]],
    ["SVK","703","Slovakia",48.7,19.7,[]],
    ["SVN","705","Slovenia",46.15,14.99,[]],
    ["SLB","090","Solomon Islands",-9.6,160.2,["solomons"]],
    ["SOM","706","Somalia",5.2,46.2,[]],
    ["ZAF","710","South Africa",-30.6,22.9,["rsa"]],
    ["SSD","728","South Sudan",7.3,30.5,[]],
    ["ESP","724","Spain",40.5,-3.7,["espana"]],
    ["LKA","144","Sri Lanka",7.9,80.8,[]],
    ["SDN","729","Sudan",15.5,30.0,[]],
    ["SUR","740","Suriname",3.9,-56.0,["surinam"]],
    ["SWE","752","Sweden",60.1,18.6,[]],
    ["CHE","756","Switzerland",46.8,8.2,[]],
    ["SYR","760","Syria",34.8,39.0,[]],
    ["TWN","158","Taiwan",23.7,121.0,["republic of china"]],
    ["TJK","762","Tajikistan",38.9,71.3,[]],
    ["TZA","834","Tanzania",-6.4,34.9,[]],
    ["THA","764","Thailand",15.9,100.99,[]],
    ["TLS","626","Timor-Leste",-8.9,125.7,["east timor","timor leste"]],
    ["TGO","768","Togo",8.6,0.8,[]],
    ["TON","776","Tonga",-21.2,-175.2,[]],
    ["TTO","780","Trinidad and Tobago",10.7,-61.2,["trinidad"]],
    ["TUN","788","Tunisia",33.9,9.5,[]],
    ["TUR","792","Turkey",38.96,35.2,["turkiye"]],
    ["TKM","795","Turkmenistan",38.97,59.6,[]],
    ["TUV","798","Tuvalu",-7.1,177.6,[]],
    ["UGA","800","Uganda",1.4,32.3,[]],
    ["UKR","804","Ukraine",48.4,31.2,[]],
    ["ARE","784","United Arab Emirates",23.4,53.8,["uae","emirates"]],
    ["GBR","826","United Kingdom",55.4,-3.4,["uk","great britain","britain","england","scotland","wales","northern ireland"]],
    ["USA","840","United States",37.1,-95.7,["usa","us","united states of america","america"]],
    ["URY","858","Uruguay",-32.5,-55.8,[]],
    ["UZB","860","Uzbekistan",41.4,64.6,[]],
    ["VUT","548","Vanuatu",-15.4,166.96,[]],
    ["VAT","336","Vatican City",41.9,12.45,["vatican","holy see"]],
    ["VEN","862","Venezuela",6.4,-66.6,[]],
    ["VNM","704","Vietnam",14.1,108.3,["viet nam"]],
    ["YEM","887","Yemen",15.6,48.5,[]],
    ["ZMB","894","Zambia",-13.1,27.8,[]],
    ["ZWE","716","Zimbabwe",-19.0,29.2,[]],
  ];

  // Inputs that could mean more than one country: ask the player to be specific.
  const AMBIGUOUS = {
    "congo": "Which Congo? Try “DR Congo” or “Republic of the Congo”.",
    "korea": "Which Korea? Try “North Korea” or “South Korea”.",
  };

  function normalize(s) {
    return String(s || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/\bst\.?\s/g, "saint ")
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/^\s*the\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  const COUNTRIES = {};
  const LOOKUP = {}; // normalized name -> iso3
  for (const [iso, num, name, lat, lon, aliases] of RAW) {
    COUNTRIES[iso] = { iso, num, name, lat, lon };
    LOOKUP[normalize(name)] = iso;
    for (const a of aliases) LOOKUP[normalize(a)] = iso;
  }

  // Countries whose name, or a common alternative name, starts with a letter.
  // Short one-word aliases ("usa", "drc") and formal names ("People's Republic of China") don't count. Mirrors server.py.
  const FORMAL = /republic|peoples|federation|federated|state of/;
  function startsWith(letter) {
    const L = letter.toLowerCase(), out = [];
    for (const [iso, , name, , , aliases] of RAW) {
      const names = [name].concat(aliases.filter((a) => (a.includes(" ") || a.length > 4) && !FORMAL.test(a)));
      if (names.some((n) => normalize(n).startsWith(L))) out.push(iso);
    }
    return out;
  }

  // Edit distance where swapping two neighbouring letters ("Frnace") counts as one edit.
  function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1,
          d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[a.length][b.length];
  }

  // Only an exact name or alias counts as an answer: no silent typo correction.
  // Returns {iso} | {ambiguous: message} | {unknown: true}
  function resolve(input) {
    const n = normalize(input);
    if (!n) return { unknown: true };
    if (AMBIGUOUS[n]) return { ambiguous: AMBIGUOUS[n] };
    if (LOOKUP[n]) return { iso: LOOKUP[n] };
    return { unknown: true };
  }

  // Spelling help for an unrecognised input: the country (or two, if tied) whose name is
  // semi-close to what was typed. Never looks at the question, so it can't give answers away.
  function suggest(input) {
    const n = normalize(input);
    if (n.length < 3) return [];
    const tol = n.length <= 4 ? 1 : n.length <= 7 ? 2 : 3;
    const best = {}; // iso -> smallest distance
    for (const key in LOOKUP) {
      if (key.length < 4 || Math.abs(key.length - n.length) > tol) continue;
      let dist = editDistance(n, key);
      if (dist > tol) continue;
      if (key[0] !== n[0]) dist += 0.5; // people rarely get the first letter wrong
      const iso = LOOKUP[key];
      if (best[iso] == null || dist < best[iso]) best[iso] = dist;
    }
    const ranked = Object.keys(best).sort((a, b) => best[a] - best[b]);
    if (!ranked.length) return [];
    return ranked.filter((iso) => best[iso] === best[ranked[0]]).slice(0, 2);
  }

  function distanceKm(a, b) {
    const A = COUNTRIES[a], B = COUNTRIES[b];
    if (!A || !B || a === b) return 0;
    const r = Math.PI / 180;
    const dLat = (B.lat - A.lat) * r, dLon = (B.lon - A.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
  }

  const api = { COUNTRIES, normalize, resolve, suggest, distanceKm, startsWith };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GW_COUNTRIES = api;
})(typeof window !== "undefined" ? window : globalThis);
