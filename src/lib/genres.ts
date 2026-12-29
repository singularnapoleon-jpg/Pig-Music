export interface GenreDefinition {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  deezerGenreId?: number;
  itunesGenreId?: number;
  subgenres: string[];
  aliases: string[];
  moods: string[];
  relatedGenreIds: string[];
  mainstreamArtists: string[];
  nicheArtists: string[];
}

/**
 * Curated registry of established, recognizable music genres.
 * Uses strict word-boundary matching so substrings (e.g. "ost" in "Dragostea")
 * never misclassify tracks or artists into unrelated genres.
 */
export const GENRE_CATALOG: GenreDefinition[] = [
  {
    id: 'rap',
    name: 'Rap',
    tagline: 'Sharp lyricism, punchy drums & chart-dominating flows',
    description: 'Storytelling, wordplay, modern melodic cadences, and relentless cadence across contemporary and classic rap.',
    accentColor: '#D9A938',
    deezerGenreId: 116,
    itunesGenreId: 18,
    subgenres: ['Trap', 'Melodic Rap', 'Conscious Rap', 'Drill', 'Southern Rap'],
    aliases: ['rap', 'trap', 'drill', 'melodic rap', 'conscious rap', 'gangsta rap', 'southern rap'],
    moods: [],
    relatedGenreIds: ['hip-hop', 'r-and-b', 'soul', 'electronic'],
    mainstreamArtists: ['Kendrick Lamar', 'Drake', 'Travis Scott', 'Future', 'J. Cole', '21 Savage', 'Lil Baby', 'Metro Boomin'],
    nicheArtists: ['Freddie Gibbs', 'JID', 'Denzel Curry', 'Vince Staples', 'Pusha T', 'Boldy James', 'Westside Gunn'],
  },
  {
    id: 'hip-hop',
    name: 'Hip-Hop',
    tagline: 'Golden-era breaks, sample craft & boundary-pushing production',
    description: 'From boom-bap foundations and jazz-rap classics to inventive contemporary auteurs shaping modern sound.',
    accentColor: '#CFA03D',
    deezerGenreId: 116,
    itunesGenreId: 18,
    subgenres: ['Boom-Bap', 'Jazz Rap', 'Abstract Hip-Hop', 'Alternative Hip-Hop', 'East Coast', 'West Coast'],
    aliases: ['hip-hop', 'hip hop', 'hiphop', 'boom bap', 'boombap', 'jazz rap', 'east coast', 'west coast', 'old school hip hop'],
    moods: [],
    relatedGenreIds: ['rap', 'r-and-b', 'soul', 'jazz'],
    mainstreamArtists: ['Tyler, The Creator', 'A$AP Rocky', 'Kanye West', 'Outkast', 'Nas', 'Lauryn Hill', 'Childish Gambino'],
    nicheArtists: ['Little Simz', 'MF DOOM', 'Nujabes', 'Smino', 'Saba', 'Earl Sweatshirt', 'Danny Brown', 'A Tribe Called Quest'],
  },
  {
    id: 'pop',
    name: 'Pop',
    tagline: 'Widescreen hooks, dancefloor sparkle & modern radio icons',
    description: 'Timeless choruses, euphoric eurodance, shimmering synth-pop, and chart-defining songwriting from every era.',
    accentColor: '#F0C946',
    deezerGenreId: 132,
    itunesGenreId: 14,
    subgenres: ['Dance-Pop', 'Synth-Pop', 'Eurodance', 'Electropop', 'Art Pop', 'Teen Pop'],
    aliases: ['pop', 'dance pop', 'dance-pop', 'eurodance', 'europop', 'synth pop', 'synthpop', 'electropop', 'alt pop', 'top 40', 'mainstream pop'],
    moods: [],
    relatedGenreIds: ['k-pop', 'disco', 'house', 'r-and-b'],
    mainstreamArtists: ['Ariana Grande', 'Dua Lipa', 'Lady Gaga', 'The Weeknd', 'Billie Eilish', 'Taylor Swift', 'Sabrina Carpenter', 'Charli xcx'],
    nicheArtists: ['Magdalena Bay', 'Caroline Polachek', 'Rina Sawayama', 'Remi Wolf', 'PinkPantheress', 'Robyn', 'Carly Rae Jepsen'],
  },
  {
    id: 'rock',
    name: 'Rock',
    tagline: 'Electric guitars, stadium drums & timeless analog edge',
    description: 'Classic anthems, garage revival, hard rock powerhouses, and six decades of essential guitar records.',
    accentColor: '#CF7E5A',
    deezerGenreId: 152,
    itunesGenreId: 21,
    subgenres: ['Classic Rock', 'Hard Rock', 'Garage Rock', 'Psychedelic Rock', 'Arena Rock'],
    aliases: ['rock', 'classic rock', 'hard rock', 'garage rock', 'psychedelic rock', 'psych rock', 'arena rock', 'soft rock'],
    moods: [],
    relatedGenreIds: ['alternative', 'punk', 'metal', 'blues'],
    mainstreamArtists: ['Fleetwood Mac', 'Led Zeppelin', 'Pink Floyd', 'Arctic Monkeys', 'Foo Fighters', 'Queen', 'The Rolling Stones', 'The Strokes'],
    nicheArtists: ['Queens of the Stone Age', 'King Gizzard & the Lizard Wizard', 'Khruangbin', 'Geese', 'Parquet Courts', 'The Black Keys'],
  },
  {
    id: 'alternative',
    name: 'Alternative',
    tagline: 'Left-of-center melodies, fuzz textures & restless songwriting',
    description: 'Art-rock visionaries, shoegaze clouds, 90s alt staples, and genre-bending bands pushing past radio templates.',
    accentColor: '#7FA7B8',
    deezerGenreId: 85,
    itunesGenreId: 20,
    subgenres: ['Alt-Rock', 'Shoegaze', 'Dream Pop', 'Grunge', 'Post-Rock', 'Art Rock'],
    aliases: ['alternative', 'alt rock', 'alt-rock', 'shoegaze', 'dream pop', 'grunge', 'post rock', 'post-rock', 'art rock'],
    moods: [],
    relatedGenreIds: ['indie', 'rock', 'punk', 'electronic'],
    mainstreamArtists: ['Radiohead', 'Tame Impala', 'Gorillaz', 'The Cure', 'Deftones', 'Muse', 'The Smashing Pumpkins', 'Lana Del Rey'],
    nicheArtists: ['Slowdive', 'My Bloody Valentine', 'Cocteau Twins', 'Duster', 'The Marias', 'Weyes Blood', 'Broadcast', 'Mk.gee'],
  },
  {
    id: 'classical',
    name: 'Classical',
    tagline: 'Orchestral grandeur, solo piano & chamber architecture',
    description: 'Timeless symphonies, luminous concertos, Baroque masterworks, and modern neo-classical compositions.',
    accentColor: '#C9C4B4',
    deezerGenreId: 98,
    itunesGenreId: 5,
    subgenres: ['Orchestral', 'Solo Piano', 'Baroque', 'Romantic', 'Chamber Music', 'Neo-Classical'],
    aliases: ['classical', 'orchestra', 'orchestral', 'symphony', 'baroque', 'chamber music', 'concerto', 'neo-classical', 'neoclassical', 'opera'],
    moods: [],
    relatedGenreIds: ['jazz', 'folk', 'blues'],
    mainstreamArtists: ['Ludovico Einaudi', 'Max Richter', 'Yo-Yo Ma', 'Lang Lang', 'Hilary Hahn', 'Yiruma', 'Olafur Arnalds'],
    nicheArtists: ['Nils Frahm', 'Ryuichi Sakamoto', 'Hania Rani', 'Joep Beving', 'Erik Satie', 'Claude Debussy', 'Frederic Chopin'],
  },
  {
    id: 'jazz',
    name: 'Jazz',
    tagline: 'Midnight brass, upright bass & fearless improvisation',
    description: 'Hard bop legends, cool modal jazz, fusion virtuosity, and the contemporary nu-jazz renaissance.',
    accentColor: '#BFA05F',
    deezerGenreId: 129,
    itunesGenreId: 11,
    subgenres: ['Modal Jazz', 'Bebop', 'Cool Jazz', 'Jazz Fusion', 'Nu-Jazz', 'Bossa Nova'],
    aliases: ['jazz', 'bebop', 'bossa nova', 'smooth jazz', 'nu-jazz', 'nujazz', 'jazz fusion', 'modal jazz', 'swing', 'big band'],
    moods: [],
    relatedGenreIds: ['blues', 'soul', 'r-and-b', 'classical'],
    mainstreamArtists: ['Miles Davis', 'John Coltrane', 'Bill Evans', 'Herbie Hancock', 'Chet Baker', 'Nina Simone', 'Kamasi Washington'],
    nicheArtists: ['Yussef Dayes', 'Alfa Mist', 'Robert Glasper', 'Ryo Fukui', 'Casiopea', 'BadBadNotGood', 'Ezra Collective', 'Nala Sinephro'],
  },
  {
    id: 'country',
    name: 'Country',
    tagline: 'Highway storytelling, acoustic steel & modern Americana',
    description: 'Outlaw legends, heartfelt Nashville ballads, bluegrass picking, and stripped-back contemporary voices.',
    accentColor: '#CFA36A',
    deezerGenreId: 84,
    itunesGenreId: 6,
    subgenres: ['Outlaw Country', 'Americana', 'Alt-Country', 'Contemporary Country', 'Bluegrass'],
    aliases: ['country', 'americana', 'outlaw country', 'alt-country', 'alt country', 'bluegrass', 'honky tonk'],
    moods: [],
    relatedGenreIds: ['folk', 'rock', 'blues', 'gospel'],
    mainstreamArtists: ['Chris Stapleton', 'Kacey Musgraves', 'Zach Bryan', 'Johnny Cash', 'Dolly Parton', 'Luke Combs', 'Morgan Wallen'],
    nicheArtists: ['Sturgill Simpson', 'Tyler Childers', 'Jason Isbell', 'Sierra Ferrell', 'Orville Peck', 'Billy Strings', 'Waxahatchee'],
  },
  {
    id: 'electronic',
    name: 'Electronic',
    tagline: 'Modular warmth, synth architecture & leftfield sound design',
    description: 'Synthwave, ambient, IDM, UK garage, drum & bass, and festival-ready electronic production.',
    accentColor: '#98B4D4',
    deezerGenreId: 106,
    itunesGenreId: 7,
    subgenres: ['Ambient', 'Synthwave', 'UK Garage', 'IDM', 'Drum & Bass', 'Downtempo'],
    aliases: ['electronic', 'edm', 'electronica', 'ambient', 'synthwave', 'uk garage', 'drum and bass', 'dnb', 'dubstep', 'trance', 'downtempo', 'idm'],
    moods: [],
    relatedGenreIds: ['house', 'techno', 'disco', 'pop'],
    mainstreamArtists: ['Daft Punk', 'ODESZA', 'Flume', 'Calvin Harris', 'RÜFÜS DU SOL', 'Porter Robinson', 'Skrillex', 'Justice'],
    nicheArtists: ['Tycho', 'Bonobo', 'Four Tet', 'Jamie xx', 'Bicep', 'Jon Hopkins', 'Aphex Twin', 'Floating Points', 'Burial'],
  },
  {
    id: 'r-and-b',
    name: 'R&B',
    tagline: 'Velvet vocals, nocturnal chords & modern alt-soul grooves',
    description: 'Intimate harmonies, sleek basslines, and lush production spanning 90s classics to contemporary R&B.',
    accentColor: '#C8A552',
    deezerGenreId: 165,
    itunesGenreId: 15,
    subgenres: ['Contemporary R&B', 'Alt-R&B', 'Neo-Soul', '90s R&B', 'Quiet Storm'],
    aliases: ['r&b', 'rnb', 'r and b', 'rhythm and blues', 'alt r&b', 'contemporary r&b', '90s r&b', 'quiet storm'],
    moods: [],
    relatedGenreIds: ['soul', 'hip-hop', 'rap', 'pop'],
    mainstreamArtists: ['SZA', 'Frank Ocean', 'Daniel Caesar', 'Brent Faiyaz', 'Steve Lacy', 'Summer Walker', 'Usher', 'Alicia Keys'],
    nicheArtists: ['Kelela', 'Blood Orange', 'Cleo Sol', 'Sampha', 'Dijon', 'Foushee', 'Raveena', 'Ari Lennox'],
  },
  {
    id: 'metal',
    name: 'Metal',
    tagline: 'Crushing riffs, kinetic percussion & towering heaviness',
    description: 'Heavy metal pioneers, thrash icons, progressive epics, atmospheric blackgaze, and modern metalcore.',
    accentColor: '#9AA0B2',
    deezerGenreId: 464,
    itunesGenreId: 1153,
    subgenres: ['Heavy Metal', 'Thrash', 'Prog Metal', 'Metalcore', 'Doom', 'Blackgaze'],
    aliases: ['metal', 'heavy metal', 'thrash metal', 'death metal', 'black metal', 'prog metal', 'progressive metal', 'metalcore', 'nu metal', 'doom metal'],
    moods: [],
    relatedGenreIds: ['rock', 'punk', 'alternative'],
    mainstreamArtists: ['Metallica', 'Black Sabbath', 'Iron Maiden', 'Tool', 'System of a Down', 'Slipknot', 'Bring Me The Horizon', 'Deftones'],
    nicheArtists: ['Gojira', 'Deafheaven', 'Opeth', 'Mastodon', 'Meshuggah', 'Sleep Token', 'Knocked Loose', 'Alcest'],
  },
  {
    id: 'reggae',
    name: 'Reggae',
    tagline: 'Dub echoes, warm sub-bass & unhurried Kingston pulse',
    description: 'Roots classics, analog dub innovations, dancehall rhythms, and timeless island songwriting.',
    accentColor: '#8FB27A',
    deezerGenreId: 144,
    itunesGenreId: 24,
    subgenres: ['Roots Reggae', 'Dub', 'Dancehall', 'Lovers Rock', 'Ska'],
    aliases: ['reggae', 'dub', 'dancehall', 'lovers rock', 'ska', 'roots reggae'],
    moods: [],
    relatedGenreIds: ['latin', 'soul', 'hip-hop'],
    mainstreamArtists: ['Bob Marley', 'Damian Marley', 'Sean Paul', 'Chronixx', 'Protoje', 'UB40', 'Peter Tosh'],
    nicheArtists: ['King Tubby', 'Lee "Scratch" Perry', 'Scientist', 'Koffee', 'Lila Iké', 'Steel Pulse', 'Dennis Brown', 'Toots & The Maytals'],
  },
  {
    id: 'latin',
    name: 'Latin',
    tagline: 'Rhythmic heat, reggaeton bounce, salsa & global crossovers',
    description: 'Contemporary urbano leaders, salsa icons, bachata romance, and visionary Spanish-language pop.',
    accentColor: '#E39B4E',
    deezerGenreId: 197,
    itunesGenreId: 12,
    subgenres: ['Reggaeton', 'Salsa', 'Bachata', 'Latin Pop', 'Latin Trap', 'Música Mexicana'],
    aliases: ['latin', 'reggaeton', 'salsa', 'bachata', 'latin trap', 'latin pop', 'urbano', 'musica mexicana', 'corridos', 'merengue', 'cumbia'],
    moods: [],
    relatedGenreIds: ['pop', 'reggae', 'hip-hop'],
    mainstreamArtists: ['Bad Bunny', 'ROSALÍA', 'Karol G', 'Rauw Alejandro', 'Peso Pluma', 'J Balvin', 'Shakira', 'Feid'],
    nicheArtists: ['Kali Uchis', 'Natalia Lafourcade', 'C. Tangana', 'Latin Mafia', 'Tainy', 'Nathy Peluso', 'Bomba Estéreo', 'Soda Stereo'],
  },
  {
    id: 'k-pop',
    name: 'K-Pop',
    tagline: 'Precision choreography, glossy hooks & global pop craft',
    description: 'Genre-blending pop, hip-hop, R&B, and hyper-melodic songwriting out of Seoul and worldwide.',
    accentColor: '#E8B84B',
    deezerGenreId: 132,
    itunesGenreId: 51,
    subgenres: ['K-Pop', 'K-R&B', 'K-Hip-Hop', 'K-Indie', 'City Pop'],
    aliases: ['k-pop', 'kpop', 'k pop', 'korean pop', 'k-r&b', 'k-hip-hop', 'k-indie', 'city pop'],
    moods: [],
    relatedGenreIds: ['pop', 'r-and-b', 'electronic', 'hip-hop'],
    mainstreamArtists: ['NewJeans', 'BTS', 'BLACKPINK', 'SEVENTEEN', 'TWICE', 'Stray Kids', 'LE SSERAFIM', 'aespa', 'IU'],
    nicheArtists: ['DEAN', 'Colde', 'Heize', 'Yerin Baek', 'Wave to Earth', 'SE SO NEON', 'DPR IAN', 'Crush'],
  },
  {
    id: 'folk',
    name: 'Folk',
    tagline: 'Wooden acoustics, hushed harmony & timeless storytelling',
    description: 'Fingerpicked confessionals, mountain roots, chamber-folk arrangements, and classic songwriters.',
    accentColor: '#98A889',
    deezerGenreId: 466,
    itunesGenreId: 10,
    subgenres: ['Contemporary Folk', 'Indie Folk', 'Chamber Folk', 'Singer-Songwriter'],
    aliases: ['folk', 'indie folk', 'chamber folk', 'singer-songwriter', 'singer songwriter', 'acoustic folk'],
    moods: [],
    relatedGenreIds: ['country', 'indie', 'classical', 'blues'],
    mainstreamArtists: ['Hozier', 'Bon Iver', 'Fleet Foxes', 'Noah Kahan', 'Bob Dylan', 'Joni Mitchell', 'Nick Drake', 'Iron & Wine'],
    nicheArtists: ['Adrianne Lenker', 'Gregory Alan Isakov', 'Vashti Bunyan', 'José González', 'Jessica Pratt', 'Sufjan Stevens'],
  },
  {
    id: 'blues',
    name: 'Blues',
    tagline: 'Raw electric bends, 12-bar grooves & foundational soul',
    description: 'Delta acoustics, Chicago electric grit, and modern blues guitarists honoring the roots of popular music.',
    accentColor: '#8B9BB4',
    deezerGenreId: 153,
    itunesGenreId: 2,
    subgenres: ['Delta Blues', 'Chicago Blues', 'Electric Blues', 'Blues Rock'],
    aliases: ['blues', 'delta blues', 'chicago blues', 'electric blues', 'blues rock'],
    moods: [],
    relatedGenreIds: ['jazz', 'soul', 'rock', 'country'],
    mainstreamArtists: ['B.B. King', 'Stevie Ray Vaughan', 'Gary Clark Jr.', 'Muddy Waters', 'Etta James', 'John Lee Hooker', 'Buddy Guy'],
    nicheArtists: ['Robert Johnson', 'Albert King', 'Howlin’ Wolf', 'Christone "Kingfish" Ingram', 'Tedeschi Trucks Band', 'Otis Rush'],
  },
  {
    id: 'soul',
    name: 'Soul',
    tagline: 'Golden horns, deep conviction & timeless vocal craft',
    description: 'Classic Motown and Stax masterpieces alongside analog-warm neo-soul and modern revivalists.',
    accentColor: '#D6A649',
    deezerGenreId: 169,
    itunesGenreId: 15,
    subgenres: ['Classic Soul', 'Neo-Soul', 'Motown', 'Funk', 'Psychedelic Soul'],
    aliases: ['soul', 'neo-soul', 'neo soul', 'motown', 'funk', 'psychedelic soul'],
    moods: [],
    relatedGenreIds: ['r-and-b', 'gospel', 'jazz', 'disco'],
    mainstreamArtists: ['Marvin Gaye', 'Stevie Wonder', 'Erykah Badu', 'Leon Bridges', 'Amy Winehouse', 'Aretha Franklin', 'Sade', 'Al Green'],
    nicheArtists: ['D’Angelo', 'Hiatus Kaiyote', 'Black Pumas', 'Durand Jones & The Indications', 'SAULT', 'Michael Kiwanuka', 'Curtis Mayfield'],
  },
  {
    id: 'punk',
    name: 'Punk',
    tagline: 'Fast chords, raw urgency & fearless DIY energy',
    description: '70s originators, post-punk sharpness, skate-punk hooks, and ferocious contemporary guitar bands.',
    accentColor: '#C96F62',
    deezerGenreId: 152,
    itunesGenreId: 21,
    subgenres: ['Post-Punk', 'Pop-Punk', 'Hardcore Punk', 'Skate Punk', 'Garage Punk'],
    aliases: ['punk', 'punk rock', 'post-punk', 'post punk', 'pop punk', 'pop-punk', 'hardcore punk', 'skate punk'],
    moods: [],
    relatedGenreIds: ['rock', 'alternative', 'metal', 'indie'],
    mainstreamArtists: ['Green Day', 'Blink-182', 'The Clash', 'Ramones', 'Paramore', 'My Chemical Romance', 'Sex Pistols'],
    nicheArtists: ['Turnstile', 'IDLES', 'Fontaines D.C.', 'Fugazi', 'Bad Brains', 'Amyl and the Sniffers', 'Viagra Boys'],
  },
  {
    id: 'indie',
    name: 'Indie',
    tagline: 'Warm tape grain, inventive hooks & independent spirit',
    description: 'Lo-fi jangle, intimate indie rock, modern bedroom-pop staples, and beloved independent albums.',
    accentColor: '#9BB08D',
    deezerGenreId: 85,
    itunesGenreId: 20,
    subgenres: ['Indie Rock', 'Indie Pop', 'Lo-Fi Indie', 'Jangle Pop', 'Bedroom Pop'],
    aliases: ['indie', 'indie rock', 'indie pop', 'bedroom pop', 'jangle pop', 'lo-fi indie'],
    moods: [],
    relatedGenreIds: ['alternative', 'folk', 'pop', 'rock'],
    mainstreamArtists: ['Clairo', 'Mitski', 'Phoebe Bridgers', 'Mac DeMarco', 'Vampire Weekend', 'Boygenius', 'Glass Animals', 'Cigarettes After Sex'],
    nicheArtists: ['Men I Trust', 'Beach House', 'Alvvays', 'Novo Amor', 'Faye Webster', 'Big Thief', 'Alex G', 'beabadoobee'],
  },
  {
    id: 'gospel',
    name: 'Gospel',
    tagline: 'Soaring choirs, Hammond organ & uplifting vocal power',
    description: 'Traditional spirituals, golden choir recordings, and contemporary gospel-soul performances.',
    accentColor: '#E0C37A',
    deezerGenreId: 169,
    itunesGenreId: 22,
    subgenres: ['Contemporary Gospel', 'Traditional Gospel', 'Choir', 'Gospel Soul'],
    aliases: ['gospel', 'contemporary gospel', 'traditional gospel', 'gospel choir', 'praise', 'worship'],
    moods: [],
    relatedGenreIds: ['soul', 'r-and-b', 'blues', 'country'],
    mainstreamArtists: ['Kirk Franklin', 'CeCe Winans', 'Maverick City Music', 'Mahalia Jackson', 'Tasha Cobbs Leonard', 'Yolanda Adams'],
    nicheArtists: ['The Clark Sisters', 'Aretha Franklin', 'Staple Singers', 'Donnie McClurkin', 'Jonathan McReynolds', 'Tye Tribbett'],
  },
  {
    id: 'disco',
    name: 'Disco',
    tagline: 'Sweeping strings, four-on-the-floor bass & mirrorball glamour',
    description: 'Golden-era 70s club symphonies, shimmering funk-disco grooves, and modern nu-disco revivals.',
    accentColor: '#E8C56E',
    deezerGenreId: 132,
    itunesGenreId: 14,
    subgenres: ['Classic Disco', 'Nu-Disco', 'Italo Disco', 'Disco-Funk', 'Euro-Disco'],
    aliases: ['disco', 'nu-disco', 'nu disco', 'italo disco', 'euro disco', 'disco funk'],
    moods: [],
    relatedGenreIds: ['house', 'soul', 'pop', 'electronic'],
    mainstreamArtists: ['Bee Gees', 'Donna Summer', 'ABBA', 'Earth, Wind & Fire', 'Chic', 'Kylie Minogue', 'Jessie Ware', 'Daft Punk'],
    nicheArtists: ['Sister Sledge', 'L’Impératrice', 'Parcels', 'Purple Disco Machine', 'Sylvester', 'Boney M.', 'Giorgio Moroder'],
  },
  {
    id: 'house',
    name: 'House',
    tagline: 'Hypnotic four-on-the-floor pulse, warm chords & late-night grooves',
    description: 'Chicago origins, French touch filters, lush deep house, and euphoric contemporary dancefloor anthems.',
    accentColor: '#6E9FD4',
    deezerGenreId: 106,
    itunesGenreId: 7,
    subgenres: ['Deep House', 'Tech House', 'French House', 'Soulful House', 'Progressive House'],
    aliases: ['house', 'deep house', 'tech house', 'french house', 'progressive house', 'soulful house', 'acid house'],
    moods: [],
    relatedGenreIds: ['techno', 'electronic', 'disco', 'pop'],
    mainstreamArtists: ['Fred again..', 'Disclosure', 'Kaytranada', 'Peggy Gou', 'Fisher', 'Calvin Harris', 'David Guetta', 'Swedish House Mafia'],
    nicheArtists: ['Kerri Chandler', 'Larry Heard', 'Moodymann', 'Honey Dijon', 'Mall Grab', 'Folamour', 'Frankie Knuckles', 'Roisin Murphy'],
  },
  {
    id: 'techno',
    name: 'Techno',
    tagline: 'Industrial precision, sub-bass tension & warehouse hypnosis',
    description: 'Detroit pioneers, Berlin minimalism, acid squelches, and driving modern peak-time techno.',
    accentColor: '#8C94B8',
    deezerGenreId: 106,
    itunesGenreId: 7,
    subgenres: ['Detroit Techno', 'Minimal Techno', 'Melodic Techno', 'Acid Techno', 'Hard Techno'],
    aliases: ['techno', 'detroit techno', 'minimal techno', 'melodic techno', 'acid techno', 'hard techno', 'industrial techno'],
    moods: [],
    relatedGenreIds: ['house', 'electronic'],
    mainstreamArtists: ['Charlotte de Witte', 'Amelie Lens', 'Tale Of Us', 'Anyma', 'Adam Beyer', 'Nina Kraviz', 'Carl Cox'],
    nicheArtists: ['Jeff Mills', 'Richie Hawtin', 'Drexciya', 'Juan Atkins', 'Robert Hood', 'Rødhåd', 'Ben Klock', 'Helena Hauff'],
  },
];

export const GENRE_MAP = new Map<string, GenreDefinition>(
  GENRE_CATALOG.map((g) => [g.id, g]),
);

function normText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9&\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const re = new RegExp(`(^|[\\s-])${escapeRegex(needle)}($|[\\s-])`, 'i');
  return re.test(haystack);
}

export function findGenreById(id: string): GenreDefinition | undefined {
  return GENRE_MAP.get(id.toLowerCase().trim());
}

/**
 * Matches a search query against genre names, aliases, and subgenres using
 * strict word-boundary checks so ordinary song titles never false-trigger genres.
 */
export function matchGenresForQuery(query: string, limit = 6): Array<{
  genre: GenreDefinition;
  score: number;
  matchedTerm: string;
}> {
  const q = normText(query);
  if (!q || q.length < 2) return [];

  const qCompact = q.replace(/[\s-]+/g, '');
  const hits: Array<{ genre: GenreDefinition; score: number; matchedTerm: string }> = [];

  for (const genre of GENRE_CATALOG) {
    let bestScore = 0;
    let bestTerm = '';

    const testCandidate = (term: string, exactBoost: number, partialBoost: number) => {
      const t = normText(term);
      if (!t) return;
      const tCompact = t.replace(/[\s-]+/g, '');
      if (q === t || qCompact === tCompact) {
        if (exactBoost > bestScore) {
          bestScore = exactBoost;
          bestTerm = term;
        }
      } else if (t.length >= 3 && containsWholePhrase(q, t)) {
        if (partialBoost > bestScore) {
          bestScore = partialBoost;
          bestTerm = term;
        }
      } else if (q.length >= 4 && containsWholePhrase(t, q)) {
        const s = Math.max(20, partialBoost - 15);
        if (s > bestScore) {
          bestScore = s;
          bestTerm = term;
        }
      }
    };

    testCandidate(genre.name, 120, 74);
    for (const alias of genre.aliases) {
      testCandidate(alias, 112, 68);
    }
    for (const sub of genre.subgenres) {
      testCandidate(sub, 102, 62);
    }

    if (bestScore > 0) {
      hits.push({ genre, score: bestScore, matchedTerm: bestTerm });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Resolves a free-text genre label from verified catalog metadata (iTunes/Deezer)
 * into the closest GenreDefinition. Intentionally avoids guessing from track titles.
 */
export function resolveGenreFromMetadata(genreLabel?: string, _textHint?: string): GenreDefinition | undefined {
  if (!genreLabel || !genreLabel.trim()) return undefined;
  const gLow = normText(genreLabel);
  if (!gLow) return undefined;
  if (gLow === 'dance' || gLow === 'eurodance' || gLow === 'europop') return GENRE_MAP.get('pop');
  if (gLow.includes('hip') && gLow.includes('hop')) return GENRE_MAP.get('hip-hop');
  if (gLow === 'rap' || gLow.includes('trap')) return GENRE_MAP.get('rap');
  if (gLow.includes('r&b') || gLow.includes('rnb') || gLow.includes('soul')) return GENRE_MAP.get('r-and-b');
  if (gLow.includes('k-pop') || gLow.includes('kpop')) return GENRE_MAP.get('k-pop');
  if (gLow.includes('electronic') || gLow.includes('edm')) return GENRE_MAP.get('electronic');
  if (gLow.includes('christian') || gLow.includes('gospel')) return GENRE_MAP.get('gospel');
  if (gLow.includes('country') || gLow.includes('americana')) return GENRE_MAP.get('country');
  if (gLow.includes('alternative')) return GENRE_MAP.get('alternative');
  if (gLow.includes('indie')) return GENRE_MAP.get('indie');
  if (gLow.includes('classical')) return GENRE_MAP.get('classical');
  if (gLow.includes('jazz')) return GENRE_MAP.get('jazz');
  if (gLow.includes('blues')) return GENRE_MAP.get('blues');
  if (gLow.includes('reggae') || gLow.includes('dub')) return GENRE_MAP.get('reggae');
  if (gLow.includes('latin') || gLow.includes('urbano') || gLow.includes('reggaeton')) return GENRE_MAP.get('latin');
  if (gLow.includes('metal')) return GENRE_MAP.get('metal');
  if (gLow.includes('punk')) return GENRE_MAP.get('punk');
  if (gLow.includes('disco')) return GENRE_MAP.get('disco');
  if (gLow.includes('house')) return GENRE_MAP.get('house');
  if (gLow.includes('techno')) return GENRE_MAP.get('techno');
  if (gLow.includes('folk') || gLow.includes('singer')) return GENRE_MAP.get('folk');
  if (gLow.includes('rock')) return GENRE_MAP.get('rock');
  if (gLow.includes('pop')) return GENRE_MAP.get('pop');
  const matches = matchGenresForQuery(genreLabel, 1);
  return matches[0] && matches[0].score >= 68 ? matches[0].genre : undefined;
}
