// The catalog's curation (docs/decisions.md, D253, D254): every style
// gallery entry and catalog design that is no longer listed, why, and the
// page its old address now redirects to, and the designs that stay listed
// with a correction to their brief (`fixes`). Written by hand, never by an
// importer, so a re-import from Drummond-IT/designs-v1 keeps it. Nothing
// here is deleted: a hidden entry still builds for a project that uses it,
// and removing its line lists it again.
const data: unknown = {
  styles: {
    ambercairn: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/frostside',
    },
    amberfall: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/larkhaven',
    },
    ambergill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/brambleloft',
    },
    amberport: {
      why: 'near-twin',
      to: '/styles/gallery/ashpoint',
    },
    ambershaw: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/briargate',
    },
    amberwyck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    ashbrae: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/sandloft',
    },
    ashding: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/galestow',
    },
    ashglen: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/timberby',
    },
    ashloft: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/osierside',
    },
    ashmarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/bayford',
    },
    ashminster: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetrise',
    },
    ashpike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thymecroft',
    },
    ashport: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gorsehelm',
    },
    ashrigg: {
      why: 'dated: centered two-button hero, purple-to-blue gradient',
      to: '/styles/gallery/briargate',
    },
    ashrise: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/lindenpike',
    },
    ashrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/poplarhithe',
    },
    ashside: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/cobblethorpe',
    },
    ashtor: {
      why: 'dated: purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    asterfall: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/frostbrae',
    },
    asterkeep: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/garnetrise',
    },
    asterlea: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cressbarrow',
    },
    astertor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/larkhaven',
    },
    bayley: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/brinemere',
    },
    bayridge: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    bayrigg: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cobblethorpe',
    },
    baytor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cressbarrow',
    },
    bayvale: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestcroft',
    },
    birchden: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    birchkirk: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/kelpthorpe',
    },
    birchleigh: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    birchmarsh: {
      why: 'dated: purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    birchmere: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/tallowsough',
    },
    birchmill: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cresswark',
    },
    birchness: {
      why: 'near-twin',
      to: '/styles/gallery/embergill',
    },
    birchridge: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/irisreach',
    },
    birchvale: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/valepike',
    },
    bramblebrae: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    bramblecroft: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestrow',
    },
    bramblehithe: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/driftport',
    },
    bramblekeep: {
      why: 'near-twin',
      to: '/styles/gallery/lindenhaven',
    },
    bramblelough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tamarindmere',
    },
    bramblemead: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    bramblemoor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/chalkbourne',
    },
    brambleport: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/dunelea',
    },
    bramblequay: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    bramblereach: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/nettlelough',
    },
    brambleridge: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/plumecroft',
    },
    bramblerise: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    brambleway: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/nectarton',
    },
    bramblewick: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/laurelmead',
    },
    briarcroft: {
      why: 'near-twin',
      to: '/styles/gallery/tamarindmere',
    },
    briardun: {
      why: 'dated: centered two-button hero, hard offset shadow',
      to: '/styles/gallery/mintloft',
    },
    briarkeep: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    brinebarrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/loampool',
    },
    brinebeck: {
      why: 'dated: no display typeface, testimonials above the fold',
      to: '/styles/gallery/huskbarrow',
    },
    brineding: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frosthaven',
    },
    brinegate: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/stoatwold',
    },
    brinegill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frostside',
    },
    brineglen: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    brinehall: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cresswark',
    },
    brinemore: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    brineport: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestcroft',
    },
    brinereach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/huskcroft',
    },
    brinerow: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    brineside: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/chalkridge',
    },
    brinestead: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/bayshaw',
    },
    brookcroft: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    brookmore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vetchcroft',
    },
    brookness: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    brookpike: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/brookton',
    },
    brookside: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    brookwick: {
      why: 'near-twin',
      to: '/styles/gallery/driftminster',
    },
    cairnbrae: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/briargate',
    },
    cairncroft: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    cairnding: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    cairngill: {
      why: 'near-twin',
      to: '/styles/gallery/brookton',
    },
    cairnleigh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/juniperden',
    },
    cairnminster: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    cairnpool: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/ivyreach',
    },
    cairnstrand: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/delphburrow',
    },
    cairntor: {
      why: 'near-twin',
      to: '/styles/gallery/driftscar',
    },
    calderbourne: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/kelpden',
    },
    calderby: {
      why: 'near-twin',
      to: '/styles/gallery/crestrow',
    },
    calderfare: {
      why: 'near-twin',
      to: '/styles/gallery/delphburrow',
    },
    caldergate: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ochrepool',
    },
    caldergill: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    calderhurst: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/amberstow',
    },
    caldermead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cobblethorpe',
    },
    calderton: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    cedarbourne: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/embergill',
    },
    cedargate: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestley',
    },
    cedarloft: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cresswark',
    },
    cedarlough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cobblethorpe',
    },
    cedarminster: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/thymerise',
    },
    cedarmore: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    cedarness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/glenbeck',
    },
    cedarpool: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/birchpike',
    },
    cedarscar: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    cedarwold: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/fjordleigh',
    },
    cedarwyck: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/sandloft',
    },
    chalkgill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/haleway',
    },
    chalkhelm: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/lindenlea',
    },
    chalkhurst: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cressbarrow',
    },
    chalkmoor: {
      why: 'near-twin',
      to: '/styles/gallery/galepoint',
    },
    chalkpool: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestrow',
    },
    chalkquay: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    chalkwark: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/stoatwold',
    },
    chalkwyck: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/amberstow',
    },
    cinderbarrow: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    cindercroft: {
      why: 'near-twin',
      to: '/styles/gallery/sagestrand',
    },
    cinderhelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/flintwyck',
    },
    cinderlough: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/larkhaven',
    },
    cindermoor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/sumacpool',
    },
    cinderquay: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/granitebarrow',
    },
    cindersough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/sagecroft',
    },
    cobbledun: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/otterstrand',
    },
    cobblemarsh: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/driftkirk',
    },
    cobblemere: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    cobbleness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestrow',
    },
    cobbleport: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/pewterkeep',
    },
    cobblestead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/haleway',
    },
    copperbrae: {
      why: 'dated: centered two-button hero, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/cedarside',
    },
    coppercroft: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cinderleigh',
    },
    copperding: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    coppergate: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vetchcroft',
    },
    copperhithe: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/poplarkirk',
    },
    copperley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/pewterbeck',
    },
    copperloft: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/brookton',
    },
    copperlough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelpike',
    },
    copperpike: {
      why: 'dated: centered two-button hero, purple-to-blue gradient',
      to: '/styles/gallery/reedley',
    },
    copperscar: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/swalewyck',
    },
    copperway: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelpike',
    },
    cressbourne: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/thymerise',
    },
    cresscroft: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/harrowmere',
    },
    cressley: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/asterkirk',
    },
    cressmere: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/nettlelough',
    },
    cressport: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/valemoor',
    },
    cressrow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/loampool',
    },
    cressway: {
      why: 'near-twin',
      to: '/styles/gallery/cedarcroft',
    },
    crestbarrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/tealcairn',
    },
    crestbrae: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/thistlesough',
    },
    crestford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    cresthall: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    crestlough: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    crestminster: {
      why: 'near-twin',
      to: '/styles/gallery/rookhurst',
    },
    crestridge: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/reedstow',
    },
    crestside: {
      why: 'near-twin',
      to: '/styles/gallery/otterstrand',
    },
    crestway: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/brinemere',
    },
    crestwick: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/mintloft',
    },
    crestwyck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchpike',
    },
    daleby: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    daleding: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    dalefall: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskthorpe',
    },
    daleford: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    dalehithe: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/shalehelm',
    },
    dalemore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/frosthaven',
    },
    daleport: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/laurelford',
    },
    daleside: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    delphcroft: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/harrowmere',
    },
    delphfall: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/thistlesough',
    },
    delphford: {
      why: 'near-twin',
      to: '/styles/gallery/briarhurst',
    },
    delphkirk: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/sorrelreach',
    },
    delphmore: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ivypike',
    },
    delphness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazford',
    },
    delphpoint: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    delphrigg: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/osierhithe',
    },
    delphtor: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    delphvale: {
      why: 'near-twin',
      to: '/styles/gallery/delphburrow',
    },
    driftdun: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/micaport',
    },
    driftglen: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskcroft',
    },
    drifthelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cedarbeck',
    },
    drifthurst: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestcroft',
    },
    dunebarrow: {
      why: 'dated: no display typeface, hard offset shadow',
      to: '/styles/gallery/vellumthorpe',
    },
    duneby: {
      why: 'near-twin',
      to: '/styles/gallery/shalehelm',
    },
    duneding: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/bayshaw',
    },
    dunemoor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/osierding',
    },
    dunestead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/halehaven',
    },
    dunewark: {
      why: 'dated: icon feature grid leads, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    duskbourne: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cobblethorpe',
    },
    duskbrae: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchpike',
    },
    dusklough: {
      why: 'near-twin',
      to: '/styles/gallery/sumacpool',
    },
    dusktor: {
      why: 'near-twin',
      to: '/styles/gallery/thymerise',
    },
    emberbarrow: {
      why: 'near-twin',
      to: '/styles/gallery/poplarley',
    },
    emberbeck: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/kelpden',
    },
    emberdun: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    embergate: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/huskbarrow',
    },
    embermere: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/shalekeep',
    },
    emberside: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/astercroft',
    },
    emberwick: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/gorsescar',
    },
    emberwyck: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    fallowbeck: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/mintfall',
    },
    fallowden: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/fernwyck',
    },
    fallowding: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/sumacgill',
    },
    fallowgill: {
      why: 'near-twin',
      to: '/styles/gallery/cresswark',
    },
    fallowley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/poplarhithe',
    },
    fallowlough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/delphburrow',
    },
    fallowshaw: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/mintloft',
    },
    fallowstrand: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tansykirk',
    },
    fernfare: {
      why: 'near-twin',
      to: '/styles/gallery/rookhurst',
    },
    fernford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/orchardgill',
    },
    fernhelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    fernhithe: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    fernhurst: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/vetchcroft',
    },
    fernkirk: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/kelpthorpe',
    },
    fernmore: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/asterness',
    },
    fernpoint: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/quillton',
    },
    fernrise: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/otterstrand',
    },
    fernshaw: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/lumenway',
    },
    fernstrand: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/topazford',
    },
    fernton: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    fjordcroft: {
      why: 'near-twin',
      to: '/styles/gallery/duskby',
    },
    fjordgill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestcroft',
    },
    fjordhall: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/garnetrise',
    },
    fjordmarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/pewterbeck',
    },
    fjordmore: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    fjordtor: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    flintbourne: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vetchfall',
    },
    flintdun: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    flinthithe: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/fjordglen',
    },
    flintpike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    flintshaw: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/osierding',
    },
    flintway: {
      why: 'dated: purple-to-blue gradient',
      to: '/styles/gallery/brambleloft',
    },
    foghall: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/lindenwark',
    },
    foghelm: {
      why: 'near-twin',
      to: '/styles/gallery/orchardwick',
    },
    fogminster: {
      why: 'near-twin',
      to: '/styles/gallery/cobblefare',
    },
    fogmoor: {
      why: 'near-twin',
      to: '/styles/gallery/sagecroft',
    },
    frostby: {
      why: 'near-twin',
      to: '/styles/gallery/brinewold',
    },
    frostcairn: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/otterstrand',
    },
    frostden: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    frostglen: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarhithe',
    },
    frostmere: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cinderwick',
    },
    frostport: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cinderwick',
    },
    frostwark: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout, hard offset shadow',
      to: '/styles/gallery/loamton',
    },
    galefall: {
      why: 'dated: no display typeface, hard offset shadow',
      to: '/styles/gallery/rushbourne',
    },
    galerow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    galewark: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/tansyport',
    },
    garnetbeck: {
      why: 'dated: gradients throughout, hard offset shadow',
      to: '/styles/gallery/driftport',
    },
    garnethall: {
      why: 'near-twin',
      to: '/styles/gallery/otterstrand',
    },
    garnetkeep: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ivywick',
    },
    garnetleigh: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/sandloft',
    },
    garnetmarsh: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhelm',
    },
    garnetness: {
      why: 'near-twin',
      to: '/styles/gallery/quillcairn',
    },
    garnetstead: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/crestley',
    },
    garnetvale: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient',
      to: '/styles/gallery/sagebrae',
    },
    glenburrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cedarcroft',
    },
    glenby: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/huskcroft',
    },
    glenfall: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/shalehelm',
    },
    glenhithe: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/larchwark',
    },
    glenhurst: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    glenloft: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazford',
    },
    glenmill: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/tansyhithe',
    },
    glenmore: {
      why: 'near-twin',
      to: '/styles/gallery/rushbourne',
    },
    glenway: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/zephyrby',
    },
    glenwold: {
      why: 'near-twin',
      to: '/styles/gallery/garnetfare',
    },
    gorsebeck: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/copperthorpe',
    },
    gorseburrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/duskby',
    },
    gorsefall: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/stoatbrae',
    },
    gorselea: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskbarrow',
    },
    gorsemore: {
      why: 'near-twin',
      to: '/styles/gallery/willowrow',
    },
    gorseridge: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/willowrow',
    },
    gorsewick: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gullrigg',
    },
    graniteburrow: {
      why: 'near-twin',
      to: '/styles/gallery/gorsehelm',
    },
    granitefall: {
      why: 'near-twin',
      to: '/styles/gallery/orchardford',
    },
    granitefare: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/calderhaven',
    },
    granitelea: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/laurelford',
    },
    graniteley: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cinderfare',
    },
    granitemead: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/merlmore',
    },
    granitemere: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/otterwyck',
    },
    granitemoor: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/fjordford',
    },
    granitepike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/tealcairn',
    },
    granitetor: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/kelprow',
    },
    granitewick: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/loamridge',
    },
    gullden: {
      why: 'near-twin',
      to: '/styles/gallery/rookloft',
    },
    gullpoint: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/lindenhaven',
    },
    gullport: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cedarcroft',
    },
    gullthorpe: {
      why: 'near-twin',
      to: '/styles/gallery/otterstrand',
    },
    gullwold: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/mintloft',
    },
    halecroft: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/reedpool',
    },
    halefall: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/rookloft',
    },
    halekeep: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/nettlelough',
    },
    halekirk: {
      why: 'near-twin',
      to: '/styles/gallery/delphburrow',
    },
    halepike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedpool',
    },
    halepoint: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/asterton',
    },
    haleside: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelhaven',
    },
    halestead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/merlgate',
    },
    harrowbeck: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cinderwick',
    },
    harrowhurst: {
      why: 'near-twin',
      to: '/styles/gallery/fernwyck',
    },
    harrowkeep: {
      why: 'near-twin',
      to: '/styles/gallery/orchardmead',
    },
    harrowmore: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    harrowness: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/chalkridge',
    },
    harrowridge: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/kelprow',
    },
    hazelcroft: {
      why: 'near-twin',
      to: '/styles/gallery/crestscar',
    },
    hazelding: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    hazelgill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cressbarrow',
    },
    hazelhelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cedarbeck',
    },
    hazelridge: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frostrise',
    },
    heathbrae: {
      why: 'dated: no display typeface, centered two-button hero, hard offset shadow',
      to: '/styles/gallery/rooktor',
    },
    heathby: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frostrise',
    },
    heathcroft: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    heathlough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    heathmoor: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    heathport: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rookhurst',
    },
    heathrise: {
      why: 'near-twin',
      to: '/styles/gallery/kelpden',
    },
    heathway: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/micaport',
    },
    holmgill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchpike',
    },
    holmhaven: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    holmkirk: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    holmleigh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/merlmore',
    },
    holmness: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/briarhurst',
    },
    holmpike: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/otterwyck',
    },
    holmscar: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelpike',
    },
    holmstow: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    holmstrand: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/dunelea',
    },
    holmwick: {
      why: 'near-twin',
      to: '/styles/gallery/poplarhithe',
    },
    holmwold: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/rushcairn',
    },
    huskbrae: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/gullscar',
    },
    huskcairn: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rowanrow',
    },
    huskhurst: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/fjordleigh',
    },
    huskleigh: {
      why: 'near-twin',
      to: '/styles/gallery/cobblefare',
    },
    huskmill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    huskminster: {
      why: 'dated: no display typeface, hard offset shadow',
      to: '/styles/gallery/lindenhaven',
    },
    huskmoor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    huskness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/osierside',
    },
    huskpike: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/reedley',
    },
    huskrigg: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/asterwyck',
    },
    huskscar: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/driftport',
    },
    husksough: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    husktor: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    huskwick: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/lindenlea',
    },
    inklebarrow: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/zephyrhurst',
    },
    inklebourne: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout, hard offset shadow',
      to: '/styles/gallery/larkhaven',
    },
    inklehithe: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    inkleport: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/mintloft',
    },
    inklerise: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/merlmore',
    },
    inklestead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ivywick',
    },
    inkleway: {
      why: 'near-twin',
      to: '/styles/gallery/tealcairn',
    },
    irisford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/lumenway',
    },
    irishurst: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/delphreach',
    },
    iriskirk: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/nettlelough',
    },
    irismarsh: {
      why: 'dated: no display typeface, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/chalkridge',
    },
    irismoor: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestrow',
    },
    irismore: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/sorrelpike',
    },
    irisrise: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/kestrelhall',
    },
    irisrow: {
      why: 'near-twin',
      to: '/styles/gallery/lindenwark',
    },
    irisway: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/brambletor',
    },
    ivyding: {
      why: 'near-twin',
      to: '/styles/gallery/haleway',
    },
    ivygate: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/glenlough',
    },
    ivykirk: {
      why: 'near-twin',
      to: '/styles/gallery/galepoint',
    },
    ivysough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ivyminster',
    },
    ivywold: {
      why: 'near-twin',
      to: '/styles/gallery/kelprow',
    },
    junipercairn: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/laurelford',
    },
    juniperhelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/merlmore',
    },
    juniperpike: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    juniperpool: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskbarrow',
    },
    juniperquay: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/asterkirk',
    },
    kelpbourne: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/rushbourne',
    },
    kelpbrae: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/asterton',
    },
    kelpburrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ryedun',
    },
    kelpmarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/quillcairn',
    },
    kelpminster: {
      why: 'near-twin',
      to: '/styles/gallery/duskgate',
    },
    kelpstrand: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/valemoor',
    },
    kelpwark: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/amberkeep',
    },
    kestrelby: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rookhurst',
    },
    kestrelford: {
      why: 'near-twin',
      to: '/styles/gallery/lumenway',
    },
    kestrelmarsh: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/cobblethorpe',
    },
    kestrelquay: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/kelprow',
    },
    kestrelstead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rookhurst',
    },
    kestrelstow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tidestow',
    },
    kestrelstrand: {
      why: 'near-twin',
      to: '/styles/gallery/poplarhithe',
    },
    larchbarrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/orchardwick',
    },
    larchbeck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rooktor',
    },
    larchbourne: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/haleway',
    },
    larchcairn: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ivywick',
    },
    larchden: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/gorsestow',
    },
    larchdun: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/fernwyck',
    },
    larchford: {
      why: 'near-twin',
      to: '/styles/gallery/reedpool',
    },
    larchglen: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thymerise',
    },
    larchkeep: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient',
      to: '/styles/gallery/lumenway',
    },
    larchmead: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/fernwyck',
    },
    larchridge: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vetchcroft',
    },
    larchstead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rookhurst',
    },
    larchton: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/thistlesough',
    },
    larchway: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/garnetfare',
    },
    larkbourne: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestrow',
    },
    larkford: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    larkhithe: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/reedkeep',
    },
    larkloft: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    larkscar: {
      why: 'near-twin',
      to: '/styles/gallery/pewterkirk',
    },
    larkstow: {
      why: 'near-twin',
      to: '/styles/gallery/osierside',
    },
    larkstrand: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    larktor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/valemoor',
    },
    larkwold: {
      why: 'near-twin',
      to: '/styles/gallery/tidestow',
    },
    laurelbrae: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cedarside',
    },
    laurelport: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/ryedun',
    },
    laurelreach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/kelpden',
    },
    laurelrise: {
      why: 'near-twin',
      to: '/styles/gallery/crestcroft',
    },
    laurelside: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetfare',
    },
    lichenburrow: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/thymecroft',
    },
    lichencairn: {
      why: 'near-twin',
      to: '/styles/gallery/briarhurst',
    },
    lichenglen: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/tamarindmere',
    },
    lichenlough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/valemoor',
    },
    lichenreach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/chalklea',
    },
    lichenridge: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/galestow',
    },
    lichenshaw: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/laurelmead',
    },
    lichenstow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestrow',
    },
    lichenstrand: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    lindenbrae: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/lindenhaven',
    },
    lindending: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestrow',
    },
    lindengill: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    lindenhelm: {
      why: 'near-twin',
      to: '/styles/gallery/kelprow',
    },
    lindenhurst: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/poplarhithe',
    },
    lindenley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlesough',
    },
    lindensough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/crestscar',
    },
    loamburrow: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/nettlelough',
    },
    loamhurst: {
      why: 'near-twin',
      to: '/styles/gallery/harrowrigg',
    },
    loamleigh: {
      why: 'near-twin',
      to: '/styles/gallery/frostside',
    },
    loamloft: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/fjordleigh',
    },
    loamstead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cinderwick',
    },
    loamthorpe: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/reedpool',
    },
    loamwark: {
      why: 'dated: centered two-button hero, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/rowanby',
    },
    loamwick: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/reedkeep',
    },
    lumendun: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    lumengill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/briarhurst',
    },
    lumenhaven: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/delphburrow',
    },
    lumenhelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/huskbarrow',
    },
    lumenley: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/asterness',
    },
    lumenloft: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/flintwyck',
    },
    lumenlough: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/tallowrigg',
    },
    lumenmead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/nettlelough',
    },
    lumenmore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestcroft',
    },
    lumenstrand: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/glenlough',
    },
    lynxbarrow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    lynxbeck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sloerow',
    },
    lynxkirk: {
      why: 'dated: centered two-button hero, hard offset shadow',
      to: '/styles/gallery/crestley',
    },
    lynxreach: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/galestow',
    },
    lynxridge: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    marlcairn: {
      why: 'near-twin',
      to: '/styles/gallery/ryedun',
    },
    marlcroft: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/quillcairn',
    },
    marlfall: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rainquay',
    },
    marlgill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/willowrow',
    },
    marlminster: {
      why: 'near-twin',
      to: '/styles/gallery/ryemarsh',
    },
    marlreach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cressbeck',
    },
    marlridge: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/garnetfare',
    },
    marlsough: {
      why: 'near-twin',
      to: '/styles/gallery/nettlewick',
    },
    marlstead: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/gorsehelm',
    },
    marlvale: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vetchcroft',
    },
    marlwick: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/lindenhaven',
    },
    marshfare: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rushbourne',
    },
    marshleigh: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/vellumthorpe',
    },
    marshpike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/asterwyck',
    },
    marshpool: {
      why: 'near-twin',
      to: '/styles/gallery/delphburrow',
    },
    marshton: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/otterstrand',
    },
    merlbarrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ambermarsh',
    },
    merlbourne: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    merlfall: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    merlkirk: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cinderleigh',
    },
    merlmarsh: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    merlscar: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    merlshaw: {
      why: 'dated: purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/inklecairn',
    },
    merlwick: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/glenlough',
    },
    micaburrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/vellumthorpe',
    },
    micaden: {
      why: 'near-twin',
      to: '/styles/gallery/plumecroft',
    },
    micahelm: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    micalough: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/cobblethorpe',
    },
    micapike: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/lynxsough',
    },
    micapool: {
      why: 'dated: centered two-button hero, hard offset shadow',
      to: '/styles/gallery/stoatbrae',
    },
    micaridge: {
      why: 'near-twin',
      to: '/styles/gallery/gullness',
    },
    micascar: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/rainquay',
    },
    mintbrae: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gullhall',
    },
    mintby: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/reedpool',
    },
    mintglen: {
      why: 'dated: no display typeface, icon feature grid leads, hard offset shadow',
      to: '/styles/gallery/rookbarrow',
    },
    minthall: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/otterwyck',
    },
    mintquay: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/duskgate',
    },
    mintscar: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetrigg',
    },
    mintway: {
      why: 'near-twin',
      to: '/styles/gallery/crestley',
    },
    mintwick: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/otterstrand',
    },
    mireby: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    mireding: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    mireford: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/fjordford',
    },
    miregill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    miremarsh: {
      why: 'near-twin',
      to: '/styles/gallery/frostside',
    },
    mirepoint: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/reedstow',
    },
    mossby: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/loamton',
    },
    mossfall: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    mosskirk: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskcroft',
    },
    mossmarsh: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/sorrelpike',
    },
    mossmead: {
      why: 'dated: icon feature grid leads, gradients throughout',
      to: '/styles/gallery/stoatden',
    },
    mossminster: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    mossport: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    mosston: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedkeep',
    },
    mosstor: {
      why: 'near-twin',
      to: '/styles/gallery/asterkirk',
    },
    nectarness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/orchardwick',
    },
    nectarsough: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/ryemarsh',
    },
    nettlebeck: {
      why: 'dated: centered two-button hero, hard offset shadow',
      to: '/styles/gallery/tamarindlough',
    },
    nettlebourne: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/bramblemore',
    },
    nettlemead: {
      why: 'near-twin',
      to: '/styles/gallery/delphburrow',
    },
    nettleshaw: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    nettlesough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestley',
    },
    oakcroft: {
      why: 'near-twin',
      to: '/styles/gallery/brookton',
    },
    oakgill: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/fjordmoor',
    },
    oakley: {
      why: 'dated: testimonials above the fold',
      to: '/styles/gallery/briarhurst',
    },
    oakmarsh: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    oakness: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/rushbourne',
    },
    oakpool: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/chalkridge',
    },
    oakrigg: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/gorsescar',
    },
    oakside: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/frosthaven',
    },
    oakstrand: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/asterness',
    },
    oaktor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ferngill',
    },
    oakway: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/zephyrpike',
    },
    ochrebeck: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/plumeness',
    },
    ochrecairn: {
      why: 'near-twin',
      to: '/styles/gallery/crestrow',
    },
    ochregill: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/rookwold',
    },
    ochreglen: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/tealcairn',
    },
    ochrelough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/frostbrae',
    },
    ochremere: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/ivywick',
    },
    ochremill: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    ochrequay: {
      why: 'near-twin',
      to: '/styles/gallery/otterstrand',
    },
    ochrerigg: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    ochreton: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelreach',
    },
    ochrevale: {
      why: 'dated: centered two-button hero, gradients throughout, hard offset shadow',
      to: '/styles/gallery/loamton',
    },
    opalhall: {
      why: 'near-twin',
      to: '/styles/gallery/brookton',
    },
    opalhelm: {
      why: 'dated: hard offset shadow',
      to: '/styles/gallery/baymore',
    },
    opalhithe: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/driftbarrow',
    },
    opalpoint: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/duskby',
    },
    opalridge: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/asterwyck',
    },
    opalscar: {
      why: 'near-twin',
      to: '/styles/gallery/glenhelm',
    },
    opaltor: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cressbarrow',
    },
    opalwyck: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/briarhurst',
    },
    orchardbrae: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    orchardby: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rowanrow',
    },
    orchardgate: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    orchardglen: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/lumenrow',
    },
    orchardmarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/osierhithe',
    },
    orchardside: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tealcairn',
    },
    orchardwyck: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/lindenwark',
    },
    osierbarrow: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    osierburrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlewark',
    },
    osierleigh: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewterkirk',
    },
    otterbrae: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frostbrae',
    },
    otterglen: {
      why: 'near-twin',
      to: '/styles/gallery/mintloft',
    },
    otterhithe: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/lindenwark',
    },
    otterloft: {
      why: 'near-twin',
      to: '/styles/gallery/ochrepool',
    },
    otterpoint: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/timberby',
    },
    otterside: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/calderbrae',
    },
    otterwold: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/gullrigg',
    },
    pebblefall: {
      why: 'dated: centered two-button hero, purple-to-blue gradient',
      to: '/styles/gallery/cedarbeck',
    },
    pebblehelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/quarryburrow',
    },
    pebblemead: {
      why: 'dated: no display typeface, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    pebblereach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cairnwick',
    },
    pebblestead: {
      why: 'near-twin',
      to: '/styles/gallery/brinewold',
    },
    pebblestrand: {
      why: 'near-twin',
      to: '/styles/gallery/cinderleigh',
    },
    pewterfare: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/asterwyck',
    },
    pewterhall: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/briarhurst',
    },
    pewterhaven: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/loamton',
    },
    pewterley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/lindenhaven',
    },
    pinebourne: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/siltminster',
    },
    pineby: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/slateglen',
    },
    pineford: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetfare',
    },
    pinegate: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    pinereach: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/fogbrae',
    },
    pineside: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/verdihithe',
    },
    pinestead: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/rainbarrow',
    },
    plumebrae: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sorrelpike',
    },
    plumeford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    plumeglen: {
      why: 'dated: no display typeface, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    plumehaven: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/cairnwick',
    },
    plumekeep: {
      why: 'dated: no display typeface, hard offset shadow',
      to: '/styles/gallery/briarhurst',
    },
    plumekirk: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/frostrise',
    },
    plumemoor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/otterwyck',
    },
    plumepoint: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/topazford',
    },
    plumereach: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/gullhall',
    },
    plumesough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlesough',
    },
    plumestow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rainquay',
    },
    poplarburrow: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/thistlesough',
    },
    poplarcroft: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetfare',
    },
    poplargill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rillby',
    },
    poplarmarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/briarhurst',
    },
    poplarmere: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/calderleigh',
    },
    poplarpike: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/emberstow',
    },
    poplarton: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/duskby',
    },
    poplartor: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/cinderwick',
    },
    quarryby: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    quarryfare: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/sprucebeck',
    },
    quarrymarsh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/brookton',
    },
    quarryridge: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/osierding',
    },
    quarryside: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/yarrowmarsh',
    },
    quillbourne: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/huskthorpe',
    },
    quillding: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/vetchcroft',
    },
    quilldun: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedstow',
    },
    quillfall: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/fjordleigh',
    },
    quillhaven: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/otterstrand',
    },
    quillmarsh: {
      why: 'near-twin',
      to: '/styles/gallery/kelprow',
    },
    quillmead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    quillpike: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cinderleigh',
    },
    quillridge: {
      why: 'near-twin',
      to: '/styles/gallery/shalehelm',
    },
    quillthorpe: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/brambleloft',
    },
    quillwark: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/shalehelm',
    },
    rainbrae: {
      why: 'near-twin',
      to: '/styles/gallery/sorrelhaven',
    },
    rainleigh: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/bayshaw',
    },
    reedbarrow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    reedgill: {
      why: 'near-twin',
      to: '/styles/gallery/lindenhaven',
    },
    reedhelm: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/frostrise',
    },
    rillhelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/laurelmead',
    },
    rillhurst: {
      why: 'near-twin',
      to: '/styles/gallery/vellumthorpe',
    },
    rillkirk: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rainquay',
    },
    rillmere: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/thistlesough',
    },
    rillmill: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    rillminster: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/delphburrow',
    },
    rillpike: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/brookton',
    },
    rillwark: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/fjordford',
    },
    rillway: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/vellumthorpe',
    },
    rillwold: {
      why: 'dated: centered two-button hero, hard offset shadow',
      to: '/styles/gallery/calderhithe',
    },
    rookford: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestcroft',
    },
    rooklea: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/birchding',
    },
    rookminster: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    rookness: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/larkminster',
    },
    rookrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/harrowglen',
    },
    rowanfall: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    rowanhaven: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/amberstow',
    },
    rowanhelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sagestrand',
    },
    rowanlea: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    rowanley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    rowanmill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/lindenhaven',
    },
    rowanmoor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/pewterbeck',
    },
    rowanreach: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/pewterbeck',
    },
    rowanrigg: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/driftminster',
    },
    rowanshaw: {
      why: 'near-twin',
      to: '/styles/gallery/huskthorpe',
    },
    rowanwark: {
      why: 'near-twin',
      to: '/styles/gallery/heathmead',
    },
    rushdun: {
      why: 'near-twin',
      to: '/styles/gallery/lindenwark',
    },
    rushfall: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazminster',
    },
    rushgill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestscar',
    },
    rushquay: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/poplarhithe',
    },
    rushreach: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/cobblethorpe',
    },
    rushwick: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/ivywick',
    },
    ryeby: {
      why: 'near-twin',
      to: '/styles/gallery/embergill',
    },
    ryeglen: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/cinderstead',
    },
    ryeley: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/otterwyck',
    },
    ryemore: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    ryeness: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/kelprow',
    },
    ryepool: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    ryestead: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlesough',
    },
    ryestow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/duskgate',
    },
    ryeton: {
      why: 'near-twin',
      to: '/styles/gallery/glenhelm',
    },
    saffronbarrow: {
      why: 'near-twin',
      to: '/styles/gallery/otterstrand',
    },
    saffronbourne: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cressbarrow',
    },
    saffrondun: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/brambleloft',
    },
    saffronhurst: {
      why: 'near-twin',
      to: '/styles/gallery/duskding',
    },
    sageding: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/asterton',
    },
    sagefare: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    sagemead: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/mireridge',
    },
    sagereach: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/holmwark',
    },
    sagevale: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/galestow',
    },
    sagewark: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/dalekeep',
    },
    sagewick: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazfare',
    },
    sandbeck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/osierside',
    },
    sandburrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cobblefare',
    },
    sandkeep: {
      why: 'near-twin',
      to: '/styles/gallery/glenbeck',
    },
    sandmere: {
      why: 'dated: no display typeface, centered two-button hero, hard offset shadow',
      to: '/styles/gallery/crestcroft',
    },
    sandpoint: {
      why: 'near-twin',
      to: '/styles/gallery/sagestrand',
    },
    sandstead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/huskbarrow',
    },
    sandthorpe: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/vellumthorpe',
    },
    sandvale: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/marshrise',
    },
    shaleding: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/larchwark',
    },
    shalemoor: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    shorebarrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/plumecroft',
    },
    shorehall: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/rookhurst',
    },
    shoremill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/briarhurst',
    },
    shoreminster: {
      why: 'near-twin',
      to: '/styles/gallery/harrowrigg',
    },
    shoremoor: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazford',
    },
    shoreshaw: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/tamarindmere',
    },
    shorestow: {
      why: 'near-twin',
      to: '/styles/gallery/rookhurst',
    },
    shoretor: {
      why: 'near-twin',
      to: '/styles/gallery/orchardmead',
    },
    siltford: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    silthelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tansykirk',
    },
    siltlough: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/asterhelm',
    },
    siltmead: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/gorsehelm',
    },
    siltquay: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/chalkridge',
    },
    slatebeck: {
      why: 'near-twin',
      to: '/styles/gallery/flintbrae',
    },
    slatecairn: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/sprucehithe',
    },
    slatecroft: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/kelpthorpe',
    },
    slateding: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/marshrise',
    },
    slatehelm: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/asterkirk',
    },
    slatekirk: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/bramblemore',
    },
    slateleigh: {
      why: 'near-twin',
      to: '/styles/gallery/frostside',
    },
    slatemere: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/lindenhaven',
    },
    slateminster: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/fallowhall',
    },
    slatepike: {
      why: 'near-twin',
      to: '/styles/gallery/shalehelm',
    },
    slateside: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/tamarindreach',
    },
    slateway: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/fernley',
    },
    slatewyck: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/reedpool',
    },
    sloeburrow: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/merlmore',
    },
    sloehall: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/rookbarrow',
    },
    sloehithe: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/vetchcroft',
    },
    sloeness: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/brookton',
    },
    sloequay: {
      why: 'near-twin',
      to: '/styles/gallery/cressbarrow',
    },
    sloeridge: {
      why: 'near-twin',
      to: '/styles/gallery/reedpool',
    },
    sloerise: {
      why: 'dated: centered two-button hero, icon feature grid leads, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/fernmoor',
    },
    sloesough: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/quarryport',
    },
    sloethorpe: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhelm',
    },
    sloewick: {
      why: 'near-twin',
      to: '/styles/gallery/duskby',
    },
    sorrelbarrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    sorrelbrae: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gorsegate',
    },
    sorrelcairn: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gullhall',
    },
    sorreldun: {
      why: 'dated: no display typeface, centered two-button hero, testimonials above the fold',
      to: '/styles/gallery/reedstow',
    },
    sorrelgate: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    sorrelhall: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/merlmore',
    },
    sorrelhithe: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/rowanby',
    },
    sorrelhurst: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/astermere',
    },
    sorrelmill: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/irisreach',
    },
    sorrelrigg: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/rushbourne',
    },
    sorrelrise: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazford',
    },
    spruceding: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/merlness',
    },
    spruceford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedpool',
    },
    sprucekeep: {
      why: 'near-twin',
      to: '/styles/gallery/glenbeck',
    },
    spruceley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/mintloft',
    },
    sprucemore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    sprucepoint: {
      why: 'near-twin',
      to: '/styles/gallery/sloerow',
    },
    sprucequay: {
      why: 'near-twin',
      to: '/styles/gallery/lindenhaven',
    },
    sprucescar: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/osierding',
    },
    sprucevale: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/fogbrae',
    },
    sprucewark: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/chalklea',
    },
    stoatburrow: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cressbarrow',
    },
    stoatglen: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/sumacthorpe',
    },
    stoathithe: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchpike',
    },
    stoatkeep: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/loamton',
    },
    stoatkirk: {
      why: 'near-twin',
      to: '/styles/gallery/inklepike',
    },
    stoatmere: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/loamton',
    },
    stoatsough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/briarhurst',
    },
    stoatstead: {
      why: 'near-twin',
      to: '/styles/gallery/ryedun',
    },
    stoatway: {
      why: 'near-twin',
      to: '/styles/gallery/frostside',
    },
    stoatwick: {
      why: 'near-twin',
      to: '/styles/gallery/cressbarrow',
    },
    sumacbarrow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    sumacley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/mireridge',
    },
    sumacloft: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/larchwark',
    },
    sumacsough: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/calderleigh',
    },
    sumacstow: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/zephyrpike',
    },
    swaleding: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/ochrepool',
    },
    swalequay: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    swaleway: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/delphburrow',
    },
    swalewick: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    tallowden: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlesough',
    },
    tallowhall: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowdun',
    },
    tallowhaven: {
      why: 'near-twin',
      to: '/styles/gallery/fallowhall',
    },
    tallowhelm: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    tallowkirk: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchding',
    },
    tallowmill: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    tamarindby: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/pewterkeep',
    },
    tamarindcroft: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tealcairn',
    },
    tamarindglen: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    tamarindhithe: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/baymore',
    },
    tamarindkeep: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/birchpike',
    },
    tansybarrow: {
      why: 'near-twin',
      to: '/styles/gallery/marshrise',
    },
    tansyburrow: {
      why: 'near-twin',
      to: '/styles/gallery/briargate',
    },
    tansyglen: {
      why: 'dated: centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/holmhurst',
    },
    tansyhaven: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/marshley',
    },
    tansyley: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/huskcroft',
    },
    tansyminster: {
      why: 'near-twin',
      to: '/styles/gallery/brookton',
    },
    tansymore: {
      why: 'dated: centered two-button hero, gradients throughout, testimonials above the fold',
      to: '/styles/gallery/rowanby',
    },
    tansypool: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestrow',
    },
    tansyreach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/brinemere',
    },
    tansyvale: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gullhall',
    },
    tealfare: {
      why: 'near-twin',
      to: '/styles/gallery/duskby',
    },
    tealglen: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/flintbrae',
    },
    tealhelm: {
      why: 'near-twin',
      to: '/styles/gallery/embergill',
    },
    tealminster: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    tealscar: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/juniperden',
    },
    tealstead: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/tansyhithe',
    },
    tealstow: {
      why: 'near-twin',
      to: '/styles/gallery/juniperley',
    },
    tealwark: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/delphburrow',
    },
    tealwick: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/fernwyck',
    },
    thistledun: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/zephyrpike',
    },
    thistleford: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedpool',
    },
    thistlemarsh: {
      why: 'near-twin',
      to: '/styles/gallery/dalekeep',
    },
    thistlemere: {
      why: 'near-twin',
      to: '/styles/gallery/rushbourne',
    },
    thistlemill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/siltminster',
    },
    thistlepoint: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cressbeck',
    },
    thistlerigg: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/sumacgill',
    },
    thistlerow: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    thornburrow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/fjordglen',
    },
    thornby: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/vellumthorpe',
    },
    thorngill: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/asterton',
    },
    thornloft: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/cobblethorpe',
    },
    thornlough: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/timberby',
    },
    thornpike: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/ivywick',
    },
    thymebourne: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/huskcroft',
    },
    thymeby: {
      why: 'near-twin',
      to: '/styles/gallery/huskbarrow',
    },
    thymeding: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    thymedun: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/thymemore',
    },
    thymekirk: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/crestcroft',
    },
    thymelea: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/kelpden',
    },
    thymemill: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tealcairn',
    },
    thymestrand: {
      why: 'near-twin',
      to: '/styles/gallery/asterness',
    },
    tidebarrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/thymecroft',
    },
    tidecairn: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/loamton',
    },
    tidefall: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/birchpike',
    },
    tidelea: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/lindenwark',
    },
    tideley: {
      why: 'near-twin',
      to: '/styles/gallery/tamarindmere',
    },
    tidepike: {
      why: 'near-twin',
      to: '/styles/gallery/pewterkirk',
    },
    tideside: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/tansyport',
    },
    tidewyck: {
      why: 'dated: hard offset shadow',
      to: '/styles/gallery/heathness',
    },
    timberbrae: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/fjordglen',
    },
    timbercairn: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/gorsegate',
    },
    timberglen: {
      why: 'dated: centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/pewtergate',
    },
    timberhelm: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/garnetfare',
    },
    timbermead: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/pewterkeep',
    },
    timberness: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    timberpike: {
      why: 'dated: no display typeface, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/huskbarrow',
    },
    timberpoint: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/birchpike',
    },
    timberstrand: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ochremoor',
    },
    topazbourne: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/brambleglen',
    },
    topazding: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/valemoor',
    },
    topazhall: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/gorsegate',
    },
    topazlough: {
      why: 'near-twin',
      to: '/styles/gallery/harrowrigg',
    },
    topazmead: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/bayburrow',
    },
    topazmill: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/stoatbrae',
    },
    topazmoor: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/sandport',
    },
    topazport: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/calderhaven',
    },
    topazreach: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/dalerow',
    },
    topazrow: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/thymerise',
    },
    topaztor: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/thymemore',
    },
    topazway: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/cedarbeck',
    },
    topazwick: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/nettlelough',
    },
    umberbeck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/juniperley',
    },
    umberkirk: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/lumenway',
    },
    umberley: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    umbermill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/quillton',
    },
    umbermore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/otterstrand',
    },
    umberstead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/merlmore',
    },
    umberstow: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/cinderwick',
    },
    umberstrand: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    umberwick: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/topazford',
    },
    umberwold: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/cressbeck',
    },
    umberwyck: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/kestrelhall',
    },
    valebeck: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/valemoor',
    },
    valebourne: {
      why: 'near-twin',
      to: '/styles/gallery/briarhurst',
    },
    valeding: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/thymemore',
    },
    valemead: {
      why: 'near-twin',
      to: '/styles/gallery/cinderwick',
    },
    valequay: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/sorrelpike',
    },
    valerise: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/willowhall',
    },
    valescar: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/cedarbeck',
    },
    valeshaw: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/flintridge',
    },
    vellumkeep: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/stoatbrae',
    },
    vellumport: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/cressbeck',
    },
    vellumrigg: {
      why: 'near-twin',
      to: '/styles/gallery/larchwyck',
    },
    vellumscar: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/swalekeep',
    },
    vellumshaw: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/briargate',
    },
    verdibourne: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    verdilough: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/valemoor',
    },
    verdimarsh: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/amberford',
    },
    verdimill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/reedpool',
    },
    verdiport: {
      why: 'near-twin',
      to: '/styles/gallery/thornden',
    },
    verdireach: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    verdirow: {
      why: 'near-twin',
      to: '/styles/gallery/poplarhithe',
    },
    verdiscar: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/ivywick',
    },
    verdistead: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tealcairn',
    },
    verditor: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/fernwyck',
    },
    verdiwark: {
      why: 'dated: no display typeface, centered two-button hero, testimonials above the fold',
      to: '/styles/gallery/brambleloft',
    },
    vetchburrow: {
      why: 'dated: centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/garnetrise',
    },
    vetchdun: {
      why: 'dated: hard offset shadow',
      to: '/styles/gallery/tealcairn',
    },
    vetchlough: {
      why: 'near-twin',
      to: '/styles/gallery/chalklea',
    },
    vetchrow: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    vinecroft: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/oakfare',
    },
    vineding: {
      why: 'dated: no display typeface, centered two-button hero, purple-to-blue gradient, gradients throughout',
      to: '/styles/gallery/rushtor',
    },
    vinefall: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/birchding',
    },
    vinegill: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/stoatbrae',
    },
    vinekirk: {
      why: 'dated: no display typeface, gradients throughout',
      to: '/styles/gallery/ivywick',
    },
    vineminster: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/willowhelm',
    },
    vinemore: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/juniperden',
    },
    vinepool: {
      why: 'dated: centered two-button hero, testimonials above the fold',
      to: '/styles/gallery/asterkirk',
    },
    vinetor: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/sloemarsh',
    },
    vinewold: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/frostside',
    },
    willowglen: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thymerise',
    },
    willowmarsh: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetrise',
    },
    willowmere: {
      why: 'near-twin',
      to: '/styles/gallery/asterkirk',
    },
    willowpike: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/crestley',
    },
    willowshaw: {
      why: 'dated: no display typeface, centered two-button hero, icon feature grid leads',
      to: '/styles/gallery/cresswark',
    },
    willowvale: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/poplarglen',
    },
    yarrowbrae: {
      why: 'near-twin',
      to: '/styles/gallery/asterkirk',
    },
    yarrowglen: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/garnetrise',
    },
    yarrowhaven: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/sloemarsh',
    },
    yarrowlea: {
      why: 'near-twin',
      to: '/styles/gallery/stoatwold',
    },
    yarrowreach: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/thistlesough',
    },
    yarrowrise: {
      why: 'dated: no display typeface, icon feature grid leads, gradients throughout',
      to: '/styles/gallery/chalkridge',
    },
    zephyrbourne: {
      why: 'near-twin',
      to: '/styles/gallery/cedarcroft',
    },
    zephyrford: {
      why: 'near-twin',
      to: '/styles/gallery/irisley',
    },
    zephyrgate: {
      why: 'dated: centered two-button hero, gradients throughout',
      to: '/styles/gallery/siltside',
    },
    zephyrlea: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/gullhall',
    },
    zephyrmere: {
      why: 'dated: no display typeface',
      to: '/styles/gallery/tamarindmere',
    },
    zephyrness: {
      why: 'dated: no display typeface, centered two-button hero',
      to: '/styles/gallery/ryedun',
    },
    zephyrside: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/duskding',
    },
    zephyrsough: {
      why: 'dated: no display typeface, icon feature grid leads',
      to: '/styles/gallery/galepoint',
    },
    zephyrwark: {
      why: 'dated: no display typeface, centered two-button hero, gradients throughout',
      to: '/styles/gallery/cobbleway',
    },
  },
  designs: {
    loopreel: {
      why: 'near-twin',
      to: '/templates/givebid',
    },
    parleydesk: {
      why: 'dated: no display typeface, emoji icons',
      to: '/templates/screens',
    },
    quotara: {
      why: 'dated: no display typeface, emoji icons',
      to: '/templates/screens',
    },
    varnel: {
      why: 'dated: no display typeface, testimonials above the fold',
      to: '/templates/screens',
    },
    zestlane: {
      why: 'dated: no display typeface, testimonials above the fold',
      to: '/templates/screens',
    },
  },
  fixes: {
    bidwell: ['purple-blue-gradient'],
    blockwise: ['emoji-clipart'],
    'bram-oduya': ['hero-carousel'],
    branchwise: ['stock-photos'],
    'elio-park': ['emoji-clipart'],
    gadabout: ['hero-carousel'],
    'harborline-law': ['stock-photos'],
    hearthwick: ['meaningless-motion'],
    hedgewise: ['heavy-nav'],
    hivelight: ['heavy-nav'],
    hollerday: ['hard-shadow'],
    jaxtrel: ['meaningless-motion'],
    kavindo: ['purple-blue-gradient'],
    kopara: ['heavy-nav'],
    levelbook: ['heavy-nav'],
    'liftoff-lab': ['stock-photos'],
    'orin-blackwood': ['hero-carousel'],
    payoutly: ['stock-photos'],
    'plain-matter': ['hero-carousel'],
    quenwick: ['purple-blue-gradient'],
    'solenne-marsh': ['meaningless-motion'],
    specwright: ['emoji-clipart'],
    sunfade: ['emoji-clipart'],
    'switchback-atlas': ['heavy-nav'],
  },
};

export default data;
