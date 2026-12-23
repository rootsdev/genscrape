/**
 * Shared helpers for Node and webpack scraper loaders.
 */

var SITE_NAMES = {
  'abmc': 'American Battle Monuments Commission',
  'ancestry-person': 'Ancestry tree profiles',
  'ancestry-record': 'Ancestry historical records',
  'archieven': 'Archieven.nl',
  'awm': 'Australian War Memorial',
  'billiongraves': 'BillionGraves',
  'cvwm': 'Canadian Virtual War Memorial',
  'digitalarkivet': 'Digitalarkivet',
  'familysearch-ancestor': 'FamilySearch Family Tree',
  'familysearch-ancestors-public': 'FamilySearch Ancestors',
  'familysearch-record': 'FamilySearch historical records',
  'findagrave': 'Find A Grave (legacy)',
  'findagrave-new': 'Find A Grave',
  'findmypast-record': 'findmypast historical records',
  'findmypast-tree': 'findmypast tree profiles',
  'fold3-memorial': 'Fold3',
  'freecen': 'FreeCEN',
  'freereg': 'FreeREG',
  'gedbas': 'GEDBAS',
  'genealogieonline': 'Genealogie Online',
  'geneanet': 'Geneanet',
  'geni': 'Geni',
  'irishgenealogy': 'IrishGenealogy.ie',
  'jewishgen': 'JewishGen',
  'legacy': 'Legacy.com',
  'myheritage-person': 'MyHeritage tree profiles',
  'myheritage-record': 'MyHeritage historical records',
  'myheritage-tree': 'MyHeritage family trees',
  'openarch': 'Open Archives',
  'rodovid': 'Rodovid',
  'thepeerage': 'thePeerage.com',
  'werelate': 'WeRelate',
  'wikitree': 'WikiTree',
  'wmgs': 'Western Michigan Genealogical Society',
  'newspapers': 'Newspapers.com',
  'wiewaswie': 'WieWasWie',
  'allefriezen': 'AlleFriezen',
  'allegroningers': 'AlleGroningers',
  'austcemindex': 'Australian Cemeteries Index',
  'familytreenow': 'FamilyTreeNow'
};

function scraperIdFromKey(key){
  return key.replace(/^\.\//, '').replace(/\.js$/, '');
}

function wrapRegister(register, id){
  return function(urls, scraper, metadata){
    if(typeof metadata === 'string'){
      metadata = { id: metadata };
    }
    metadata = metadata || {};
    if(!metadata.id){
      metadata.id = id;
    }
    if(!metadata.name){
      metadata.name = SITE_NAMES[id] || id;
    }
    register(urls, scraper, metadata);
  };
}

function registerModule(register, key, scraperModule){
  if(typeof scraperModule === 'function'){
    scraperModule(wrapRegister(register, scraperIdFromKey(key)));
  }
}

module.exports = {
  SITE_NAMES: SITE_NAMES,
  scraperIdFromKey: scraperIdFromKey,
  wrapRegister: wrapRegister,
  registerModule: registerModule
};
