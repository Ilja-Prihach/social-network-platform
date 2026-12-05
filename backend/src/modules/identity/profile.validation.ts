import { PublicHttpError } from '../../shared/public-http-error';
import { validUserName } from './registration.validation';

// Codes from the existing general-information country/city selectors.
const citiesByCountry: Record<string, readonly string[]> = {
  belarus: ['minsk', 'brest', 'gomel', 'grodno', 'vitebsk', 'mogilev'],
  russia: [
    'moscow',
    'saint-petersburg',
    'novosibirsk',
    'yekaterinburg',
    'kazan',
    'nizhny-novgorod',
  ],
  israel: ['jerusalem', 'tel-aviv', 'haifa', 'rishon-lezion', 'petah-tikva', 'ashdod'],
  poland: ['warsaw', 'krakow', 'lodz', 'wroclaw', 'poznan', 'gdansk'],
  germany: ['berlin', 'hamburg', 'munich', 'cologne', 'frankfurt', 'stuttgart'],
  italy: ['rome', 'milan', 'naples', 'turin', 'palermo', 'bologna'],
  spain: ['madrid', 'barcelona', 'valencia', 'seville', 'zaragoza', 'malaga'],
  france: ['paris', 'marseille', 'lyon', 'toulouse', 'nice', 'nantes'],
  norway: ['oslo', 'bergen', 'trondheim', 'stavanger', 'drammen', 'fredrikstad'],
  sweden: ['stockholm', 'gothenburg', 'malmo', 'uppsala', 'vasteras', 'orebro'],
  usa: ['washington-dc', 'new-york', 'los-angeles', 'chicago', 'houston', 'phoenix'],
  canada: ['ottawa', 'toronto', 'montreal', 'vancouver', 'calgary', 'edmonton'],
};

export interface ProfileUpdate {
  userName: string;
  firstName: string;
  lastName: string;
  country: string | null;
  city: string | null;
  region: string;
  dateOfBirth: string | null;
  aboutMe: string;
}

export function validateProfileUpdate(body: unknown, today = new Date()): ProfileUpdate {
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'A JSON object is required');
  const input = body as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const allowed = [
    'userName',
    'firstName',
    'lastName',
    'country',
    'city',
    'region',
    'dateOfBirth',
    'aboutMe',
  ];
  if (Object.keys(input).some((key) => !allowed.includes(key)))
    throw new PublicHttpError(
      400,
      'VALIDATION_ERROR',
      'Only general-information fields can be updated',
    );

  const text = (field: string, required = false): string => {
    const value = input[field] ?? (required ? undefined : '');
    if (
      typeof value !== 'string' ||
      value.includes('\0') ||
      Buffer.from(value, 'utf8').toString('utf8') !== value
    ) {
      fields[field] = 'Enter a valid text value';
      return '';
    }
    const normalized = value.trim();
    if (required && !normalized) fields[field] = 'This field is required';
    return normalized;
  };
  const userName = text('userName', true);
  const firstName = text('firstName', true);
  const lastName = text('lastName', true);
  const region = text('region');
  const aboutMe = text('aboutMe');
  if (!validUserName(userName)) fields.userName = 'Use 3–30 Latin letters, digits or underscores';
  if (Array.from(aboutMe).length > 200) fields.aboutMe = 'Use at most 200 characters';

  const country = text('country') || null;
  const city = text('city') || null;
  if (country && !Object.hasOwn(citiesByCountry, country))
    fields.country = 'Select an available country';
  if (
    city &&
    (!country ||
      !Object.hasOwn(citiesByCountry, country) ||
      !citiesByCountry[country].includes(city))
  )
    fields.city = 'Select a city belonging to the selected country';

  const dateOfBirth = text('dateOfBirth') || null;
  if (dateOfBirth) {
    const date = new Date(`${dateOfBirth}T00:00:00.000Z`);
    if (
      !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateOfBirth) ||
      dateOfBirth.startsWith('0000-') ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dateOfBirth
    ) {
      fields.dateOfBirth = 'Enter a valid date in YYYY-MM-DD format';
    } else {
      let age = today.getUTCFullYear() - date.getUTCFullYear();
      if (
        today.getUTCMonth() < date.getUTCMonth() ||
        (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate())
      )
        age--;
      if (age < 13) fields.dateOfBirth = 'Age must be at least 13 years';
    }
  }
  if (Object.keys(fields).length)
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the profile fields', fields);
  // Never spread the caller's object into a database update.
  return { userName, firstName, lastName, country, city, region, dateOfBirth, aboutMe };
}

export function parseProfileId(rawId: string): number {
  const id = /^[1-9][0-9]*$/.test(rawId) ? Number(rawId) : NaN;
  if (!Number.isSafeInteger(id) || id > 2147483647)
    throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
  return id;
}
