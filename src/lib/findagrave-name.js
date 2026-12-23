var utils = require('./utils'),
    GedcomX = require('gedcomx-js');

/**
 * Read a Find A Grave memorial heading.
 *
 * Maiden names are italicized (`<i>` / `<em>`) when they differ from the
 * married surname. Badge spans (Veteran, Famous memorial) are ignored.
 *
 * @param {Element} heading
 * @returns {{nameText: String, maiden: String}}
 */
function readHeading(heading){
  var clone = heading.cloneNode(true),
      maiden = '',
      italic, nameText;

  Array.prototype.forEach.call(clone.querySelectorAll('span'), function(span){
    if(span.parentNode){
      span.parentNode.removeChild(span);
    }
  });

  italic = clone.querySelector('i, em');
  if(italic){
    maiden = collapse(italic.textContent);
    if(italic.parentNode){
      italic.parentNode.removeChild(italic);
    }
  }

  nameText = collapse(clone.textContent);
  return {
    nameText: nameText,
    maiden: maiden
  };
}

/**
 * Build the GEDCOM X name list for a Find A Grave memorial.
 *
 * The displayed / married name is always first so existing consumers that
 * read `names[0]` keep working. When an italic maiden name is present it is
 * recorded as a second `BirthName` instead of being stuffed into the given
 * name or dropped.
 *
 * @param {String} nameText Heading text with the maiden name removed
 * @param {String=} maidenName Italic maiden / birth surname
 * @returns {GedcomX.Name[]}
 */
function namesFromHeading(nameText, maidenName){
  var parsed = parseDisplayName(nameText, maidenName),
      names = [buildName(parsed.given, parsed.surname, parsed.suffix)];

  if(parsed.maiden){
    names.push(buildName(parsed.given, parsed.maiden, parsed.suffix, 'http://gedcomx.org/BirthName'));
  }

  return names;
}

/**
 * @param {String} nameText
 * @param {String=} maidenName
 * @returns {{given: String, surname: String, suffix: String, maiden: String}}
 */
function parseDisplayName(nameText, maidenName){
  var suffix = '',
      parts,
      maiden = collapse(maidenName);

  nameText = collapse(nameText).replace(/\s+,/g, ',');
  parts = nameText.split(',');
  if(parts.length > 1){
    suffix = collapse(parts.slice(1).join(','));
    nameText = collapse(parts[0]);
  } else {
    nameText = collapse(parts[0]);
  }

  if(maiden){
    nameText = removeToken(nameText, maiden);
  }

  parts = utils.splitName(nameText);
  return {
    given: parts[0] || '',
    surname: parts[1] || '',
    suffix: suffix,
    maiden: maiden
  };
}

function buildName(given, surname, suffix, type){
  var nameForm = {
        parts: [
          {
            type: 'http://gedcomx.org/Given',
            value: given
          },
          {
            type: 'http://gedcomx.org/Surname',
            value: surname
          }
        ]
      },
      name;

  if(suffix){
    nameForm.parts.push({
      type: 'http://gedcomx.org/Suffix',
      value: suffix
    });
  }

  name = GedcomX.Name().addNameForm(nameForm);
  if(type){
    name.setType(type);
  }
  return name;
}

function collapse(text){
  return (text || '').replace(/\s+/g, ' ').trim();
}

function removeToken(text, token){
  var escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return collapse(text.replace(new RegExp('(?:^|\\s)' + escaped + '(?=\\s|$)'), ' '));
}

module.exports = {
  readHeading: readHeading,
  namesFromHeading: namesFromHeading,
  parseDisplayName: parseDisplayName
};
