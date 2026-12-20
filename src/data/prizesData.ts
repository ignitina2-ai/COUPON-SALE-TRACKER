export interface PrizeItem {
  prize_no: string;
  prize_item: string;
  display_sponsor: string;
  origin_sponsor: string;
  contact_number?: string;
  contact_name?: string;
}

export interface PrizeTrackingInfo {
  status: 'PENDING' | 'SPONSOR' | 'TRUST' | 'CASH';
  amount?: number;
  contactNumber?: string;
  contactName?: string;
  updatedAt?: string;
}

export type PrizeTrackingMap = Record<string, PrizeTrackingInfo>;

export interface ReceivedAmountEntry {
  id?: string;
  name: string;
  amount: number;
  date?: string;
}

export interface PrizeWinnerEntry {
  couponNumber: string;
  updatedAt?: string;
  updatedBy?: string;
  collected?: boolean;
  collectorName?: string;
  collectorPhone?: string;
  collectedAt?: string;
}

export type PrizeWinnerMap = Record<string, PrizeWinnerEntry>;

export const INITIAL_PRIZES_DATA: PrizeItem[] = [
  {"prize_no": "1st Prize", "prize_item": "SCOOTER (HONDA ACTIVA)", "display_sponsor": "പരേതനായ കമ്പട്ടിക്കൽ വിൻസെന്റിന്റെയും ജനോവ വിൻസെന്റിന്റെയും സ്മരണയ്ക്കായി മക്കളും ചെറുമക്കളും", "origin_sponsor": "പരേതനായ കമ്പട്ടിക്കൽ വിൻസെന്റിന്റെ ജനോവ വിൻസെന്റിന്റെയും സ്മരണയ്ക്കായി മക്കളും ചെറുമക്കളും"},
  {"prize_no": "2nd Prize", "prize_item": "1 TON SPLIT A/C", "display_sponsor": "VASFA SEA FOODS, ശക്തികുളങ്ങര", "origin_sponsor": "VASFA SEA FOODS, ശക്തികുളങ്ങര"},
  {"prize_no": "3rd Prize", "prize_item": "32\" LED SMART TV", "display_sponsor": "LIXON BETHEL FUELS, കുരീപ്പുഴ", "origin_sponsor": "C/O EDISON"},
  {"prize_no": "4th Prize", "prize_item": "WASHING MACHINE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "കോട്ടക്കുന്നിൽ പരേതനായ K A ഫ്രാൻസിസിന്റെ സ്മരണയ്ക്കായ് ടെറൻസ് ഫ്രാൻസിസ്"},
  {"prize_no": "5th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ", "origin_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ"},
  {"prize_no": "6th Prize", "prize_item": "WASHING MACHINE", "display_sponsor": "ശ്രീ. യേശുദാസ് സേവിയർ കാട്ടുവിള", "origin_sponsor": "ശ്രീ. യേശുദാസ് സേവിയർ, കാട്ടുവിള"},
  {"prize_no": "7th Prize", "prize_item": "MIXER GRINDER", "display_sponsor": "ശ്രീ. ജോയിഡ് കസ്മേൽ, ചിറക്കര സ്റ്റോർ, മതിലിൽ", "origin_sponsor": "ശ്രീ. ജോയിഡ് കസ്മേൽ, ചിറക്കര സ്റ്റോർ, മതിലിൽ"},
  {"prize_no": "8th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോർജ്ജ് ആന്റണി കിഴക്കേവിള", "origin_sponsor": "ശ്രീ. ജോർജ്ജ് ആന്റണി കിഴക്കേവിള"},
  {"prize_no": "9th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "മോർണിംഗ് സ്റ്റാർ, പെയിന്റിംഗ് സർവീസ് കടവൂർ", "origin_sponsor": "മോർണിംഗ് സ്റ്റാർ, പെയിന്റിംഗ് സർവീസ് കടവൂർ"},
  {"prize_no": "10th Prize", "prize_item": "GIFT BOX", "display_sponsor": "തങ്കച്ചൻ മേലയിൽ, V.G INDUSTRIES, KUREEPUZHA, KOLLAM", "origin_sponsor": "THANKACHAN MELAYIL"},
  {"prize_no": "11th Prize", "prize_item": "GRINDER", "display_sponsor": "ശ്രീ. ക്രിസ്റ്റഫർ ദാസൻ, കൊച്ചു പോച്ചയിൽ", "origin_sponsor": "ശ്രീ. ക്രിസ്റ്റഫർ ദാസൻ, കൊച്ചു പോച്ചയിൽ"},
  {"prize_no": "12th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. ഡോമിനിക്ക്, നിയാമോൾ ട്രാവൽസ് കോട്ടയത്തുകടവ്", "origin_sponsor": "ശ്രീ. ഡോമിനിക്ക്, നിയാമോൾ ട്രാവൽസ് കോട്ടയത്തുകടവ്"},
  {"prize_no": "13th Prize", "prize_item": "AIR FRYER", "display_sponsor": "ശ്രീ. V N നെപ്പോളിയൻ കമ്പനികട", "origin_sponsor": "ശ്രീ. V N നെപ്പോളിയൻ, കമ്പനികട"},
  {"prize_no": "14th Prize", "prize_item": "THERMAL COOKER", "display_sponsor": "ശ്രീ. മൈക്കിൾ ജോസഫ്, സെന്റ് ജോസഫ് കോട്ടേജ് മതിലിൽ", "origin_sponsor": "ശ്രീ. മൈക്കിൾ ജോസഫ്, സെന്റ് ജോസഫ് കോട്ടേജ് മതിലിൽ"},
  {"prize_no": "15th Prize", "prize_item": "CYCLE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "സിറോഷ് അഭ്യുദകാംക്ഷി"},
  {"prize_no": "16th Prize", "prize_item": "CEILING FAN", "display_sponsor": "ശ്രീ. നിസാം ഡെയ്‌ലി ഫ്രഷ് വെജിറ്റബിൾസ് കോട്ടയത്ത് കടവ്", "origin_sponsor": "ശ്രീ. നിസാം ഡെയ്‌ലി ഫ്രഷ്, കോട്ടയത്ത് കടവ്"},
  {"prize_no": "17th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ഗോൾഡി തങ്കച്ചൻ, മേലയിൽ കടയിൽ", "origin_sponsor": "ശ്രീ. ഗോൾഡി തങ്കച്ചൻ, മേലയിൽ കടയിൽ"},
  {"prize_no": "18th Prize", "prize_item": "CEILING FAN", "display_sponsor": "ശ്രീ. എഡിസൺ കാട്ടുവിള", "origin_sponsor": "ശ്രീ. എഡിസൺ കാട്ടുവിള"},
  {"prize_no": "19th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. എഡിസൺ വിൻസെൻറ് മണ്ണുക്കുഴി സ്നേഹധാര", "origin_sponsor": "ശ്രീ. എഡിസൺ വിൻസെൻറ് മണ്ണുക്കുഴി സ്നേഹധാര"},
  {"prize_no": "20th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോസഫ് പൗളിൻ, ജോസ് വില്ല കുരീപ്പുഴ", "origin_sponsor": "ശ്രീ. ജോസഫ് പൗളിൻ, ജോസ് വില്ല കുരീപ്പുഴ"},
  {"prize_no": "21st Prize", "prize_item": "GAS STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Shibu Joseph (Fathima College) അഭ്യുദകാംക്ഷി"},
  {"prize_no": "22nd Prize", "prize_item": "BP APPARATUS & GLUCOMETER", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ട്രസ്റ്റ് മെംബേഴ്സ് (Pend. Prize)"},
  {"prize_no": "23rd Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "കിഴക്കേവിള പുതുവലിൽ പരേതനായ ആന്റണി ലൂക്കോസിന്റെ സ്മരണയ്ക്കായ് ശ്രീ. റൊണാൾഡോ ജോസഫ്", "origin_sponsor": "കിഴക്കേവിള പുതുവലിൽ പരേതനായ ആന്റണി ലൂക്കോസിന്റെ സ്മരണയ്ക്കായ് ശ്രീ. റൊണാൾഡോ ജോസഫ്"},
  {"prize_no": "24th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ഹയറിക് വാൾട്ടർ മേലയിൽ", "origin_sponsor": "ശ്രീ. ഹയറിക് വാൾട്ടർ, മേലയിൽ"},
  {"prize_no": "25th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ഇന്നസെന്റ് ജോഷ്വാ സെന്റ് ജോർജ് ഫിഷ് സ്റ്റാൾ, കടവൂർ", "origin_sponsor": "ശ്രീ. ഇന്നസെന്റ് ജോഷ്വാ സെന്റ് ജോർജ് ഫിഷ് സ്റ്റാൾ, കടവൂർ"},
  {"prize_no": "26th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. യേശുദാസൻ ഡൊമിനിക്ക് ഹോളി വില്ല അരിക്കാകുഴി", "origin_sponsor": "ശ്രീ. യേശുദാസൻ ഡൊമിനിക്ക്, ഹോളി വില്ല അരിക്കാകുഴി"},
  {"prize_no": "27th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്", "origin_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്"},
  {"prize_no": "28th Prize", "prize_item": "MIXER GRINDER", "display_sponsor": "ശ്രീ. ലാൽ വർഗീസ് ഷിലോ ഭവൻ", "origin_sponsor": "ശ്രീ. ലാൽ വർഗീസ് ഷിലോ ഭവൻ"},
  {"prize_no": "29th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. ക്രിസ്റ്റഫർ ജോൺ ആരോൺ ലാന്റ്", "origin_sponsor": "ശ്രീ. ക്രിസ്റ്റി ജോൺ, ആരോൺ ലാന്റ്"},
  {"prize_no": "30th Prize", "prize_item": "MICROWAVE OVEN", "display_sponsor": "ശ്രീമതി. ഡോണ മേരി ആന്റണി. അരോമ ഭവൻ", "origin_sponsor": "ശ്രീമതി. ഡോണ മേരി ആന്റണി. അരോമ ഭവൻ"},
  {"prize_no": "31st Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. വിൽസൺ K P നിവാസ്, മതിലിൽ", "origin_sponsor": "ശ്രീ. വിൽസൺ K P നിവാസ്, മതിലിൽ"},
  {"prize_no": "32nd Prize", "prize_item": "5 LTRS PRESSURE COOKER", "display_sponsor": "ശ്രീ. ജേക്കബ് ജോക്കിൻ മുതിരവിള", "origin_sponsor": "ശ്രീ. ജേക്കബ് ജോക്കിൻ, മുതിരവിള"},
  {"prize_no": "33rd Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Igni's"},
  {"prize_no": "34th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോസ് ഗബ്രിയേൽ ജോസ് ഭവൻ", "origin_sponsor": "ശ്രീ. ജോസ് ഗബ്രിയേൽ ജോസ് ഭവൻ"},
  {"prize_no": "35th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Agnal das. Kanayil അഭ്യുദകാംക്ഷി"},
  {"prize_no": "36th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ശ്രീ. ചാൾസ് ആന്റപ്പൻ, ചാൾസ് സൗണ്ട്, കടവൂർ", "origin_sponsor": "ശ്രീ. ചാൾസ് ആന്റപ്പൻ, ചാൾസ് സൗണ്ട് കടവൂർ"},
  {"prize_no": "37th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ലൗഷോർ ഹോം സ്റ്റേ, കുരീപ്പുഴ", "origin_sponsor": "ലൗഷോർ ഹോം സ്റ്റേ, കുരീപ്പുഴ"},
  {"prize_no": "38th Prize", "prize_item": "CYCLE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "കോട്ടക്കുന്നിൽ പരേതനായ K A ഫ്രാൻസിസിന്റെ സ്മരണയ്ക്കായ് ടെറൻസ് ഫ്രാൻസിസ്"},
  {"prize_no": "39th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "കിഴക്കേവിള പരേതനായ ജോൺ ചാർളിയുടെ സ്മരണക്കായ് മകൾ ഡയാന", "origin_sponsor": "കിഴക്കേവിള പരേതനായ ജോൺ ചാർലിയുടെ സ്മരണക്കായ് മകൾ ഡയാന"},
  {"prize_no": "40th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. ആന്റണി ചാക്കോ", "origin_sponsor": "ശ്രീ. ആന്റണി ചാക്കോ"},
  {"prize_no": "41st Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. അലക്സ് പാസ്ക്കൽ കാട്ടുവിള", "origin_sponsor": "ശ്രീ. അലക്സ് പാസ്ക്കൽ കാട്ടുവിള"},
  {"prize_no": "42nd Prize", "prize_item": "MIXER GRINDER", "display_sponsor": "ശ്രീ. ജോയി സെബാസ്റ്റ്യൻ കല്ലൂർവിള കിഴക്കതിൽ", "origin_sponsor": "ശ്രീ. ജോയി സെബാസ്റ്റ്യൻ, കല്ലൂർവിള കിഴക്കതിൽ"},
  {"prize_no": "43rd Prize", "prize_item": "GAS STOVE", "display_sponsor": "ഡോ. ജോർജ്ജ് അലോഷ്യസ് മേലയിൽ", "origin_sponsor": "ഡോ. ജോർജ്ജ് അലോഷ്യസ്, മേലയിൽ"},
  {"prize_no": "44th Prize", "prize_item": "CEILING FAN", "display_sponsor": "ശ്രീമതി. ലീലാമ്മ ജോയി ലീലാ ഭവനം", "origin_sponsor": "ശ്രീമതി. ലീലാമ്മ ജോയി, ലീലാ ഭവനം"},
  {"prize_no": "45th Prize", "prize_item": "ELECTRIC KETTLE", "display_sponsor": "ശ്രീ. എബിൻ എഡിസൺ വലിയാട്ടുവിള", "origin_sponsor": "ശ്രീ. എബിൻ എഡിസൺ വലിയാട്ടുവിള"},
  {"prize_no": "46th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ആൽവിൻ ഫിലിപ്പ് റീന ഭവൻ", "origin_sponsor": "ശ്രീ. ആൽവിൻ ഫിലിപ്പ് ഇമ്മാനുവെൽ കോട്ടേജ്"},
  {"prize_no": "47th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ജയൻ ജോൺ അഭ്യുദകാംക്ഷി"},
  {"prize_no": "48th Prize", "prize_item": "GIFT BOX", "display_sponsor": "തങ്കച്ചൻ മേലയിൽ, V.G INDUSTRIES, KUREEPUZHA, KOLLAM", "origin_sponsor": "THANKACHAN MELAYIL"},
  {"prize_no": "49th Prize", "prize_item": "MICROWAVE OVEN", "display_sponsor": "ശ്രീ. നോർബൻ കാട്ടുവിള", "origin_sponsor": "ശ്രീ. നോർബൻ, കാട്ടുവിള"},
  {"prize_no": "50th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "കെ ആർ ട്രേഡേഴ്സ് & സൂപ്പർ മാർക്കറ്റ് കോട്ടയത്ത് കടവ്", "origin_sponsor": "കെ ആർ ട്രേഡേഴ്സ് & സൂപ്പർ മാർക്കറ്റ്, കോട്ടയത്ത് കടവ്"},
  {"prize_no": "51st Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. സാംസൺ ഡമാസിസ് ഹോളി ഫാമിലി സ്റ്റുഡിയോ കാവനാട്", "origin_sponsor": "ശ്രീ. സാംസൺ ഡമാസിസ് ഹോളി ഫാമിലി സ്റ്റുഡിയോ കാവനാട്"},
  {"prize_no": "52nd Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ഫ്രാങ്ക്ളിൻ, സ്റ്റീഫൻ ഫ്രാങ്ക് ഡേൽ", "origin_sponsor": "ശ്രീ. ഫ്രാങ്ക്ലിൻ, സ്റ്റീഫൻ ഫ്രാങ്ക് ഡേൽ"},
  {"prize_no": "53rd Prize", "prize_item": "GAS STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Shibu Joseph (Fathima College) അഭ്യുദകാംക്ഷി"},
  {"prize_no": "54th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോണി ജോസഫ്, ജോണിസ് ഇവന്റ്സ്, കടവൂർ", "origin_sponsor": "ശ്രീ. ജോണി ജോസഫ്, ജോണി ഇവന്റ്സ് കടവൂർ"},
  {"prize_no": "55th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Fijo അഭ്യുദകാംക്ഷി"},
  {"prize_no": "56th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീമതി. രജനി നീക്സൺ റീന ഭവൻ", "origin_sponsor": "ശ്രീമതി. രജനി നീക്സൺ, റീന ഭവൻ"},
  {"prize_no": "57th Prize", "prize_item": "GAS STOVE", "display_sponsor": "തീരം കേറ്ററിംഗ് അഷ്ടമുടി", "origin_sponsor": "തീരം കേറ്ററിംഗ് , അഷ്ടമുടി"},
  {"prize_no": "58th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. വില്യംസ് ജെ നെറ്റോ ശക്തികുളങ്ങര", "origin_sponsor": "ശ്രീ. വില്യംസ് ജെ നെറ്റോ ശക്തികുളങ്ങര"},
  {"prize_no": "59th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ശ്രീ. ജായി ഉനിയാസ് സിയോൺ വില്ല", "origin_sponsor": "ശ്രീ. ജായി ഉനിയാസ്, സിയോൺ വില്ല"},
  {"prize_no": "60th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. സജി ഭാർഗവൻ സരോജം മതിലിൽ", "origin_sponsor": "ശ്രീ. സജി ഭാർഗവൻ, സരോജം മതിലിൽ"},
  {"prize_no": "61st Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്", "origin_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്"},
  {"prize_no": "62nd Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Agnal das. Kanayil അഭ്യുദകാംക്ഷി"},
  {"prize_no": "63rd Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. വിനോദ് ബ്രൌൺ വിനോദ് ഭവൻ കുരിപ്പുഴ", "origin_sponsor": "ശ്രീ. വിനോദ് ബ്രൌൺ , വിനോദ് ഭവൻ കുരിപ്പുഴ"},
  {"prize_no": "64th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. ഗോഡ് വിൻ വിൽസൺ മുതിരവിളയിൽ", "origin_sponsor": "ശ്രീ. ഗോഡ് വിൻ വിൽസൺ മുതിരവിളയിൽ"},
  {"prize_no": "65th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ഷാജി ആൽബർട്ട്, ചക്കിയഴികം", "origin_sponsor": "ശ്രീ. ഷാജി ആൽബർട്ട്, ചക്കിയഴികം"},
  {"prize_no": "66th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ആന്റണി കസ്മേൽ മതിലിൽ", "origin_sponsor": "ശ്രീ. ആന്റണി കസ്മേൽ, മതിലിൽ"},
  {"prize_no": "67th Prize", "prize_item": "CYCLE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Sathya Prakash അഭ്യുദകാംക്ഷി"},
  {"prize_no": "68th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "പരേതനായ പരപ്പത്ത് ജോർജിന്റെ സ്മരണയ്ക്ക് കുടുംബാംഗങ്ങൾ", "origin_sponsor": "ട്രസ്റ്റ് മെംബേഴ്സ് Pauline"},
  {"prize_no": "69th Prize", "prize_item": "INDUCTION STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "മേരി ദാസൻ കലാടിയം കടവൂർ അഭ്യുദകാംക്ഷി"},
  {"prize_no": "70th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ശ്രീ. അലക്സ് തിമോത്തിയോസ് ലേക് ഓഫ് അൽ സൈമ, മതിലിൽ", "origin_sponsor": "ശ്രീ. അലക്സ് തിമോത്തിയോസ് ലേക് ഓഫ് അൽ സൈമ, മതിലിൽ"},
  {"prize_no": "71st Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. സുനു ഗ്രിഗറി, മേലയിൽ", "origin_sponsor": "ശ്രീ. സുനു ഗ്രിഗറി, മേലയിൽ"},
  {"prize_no": "72nd Prize", "prize_item": "3 BURNER GAS STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ശ്രീ. സെബാസ്റ്റ്യൻ തോമസ് അഭ്യുദകാംക്ഷി"},
  {"prize_no": "73rd Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ലാൽ ഹെൻറി, ലാബ് റേയ്സ് കോട്ടയത്തുകടവ്", "origin_sponsor": "ശ്രീ. ലാൽ ഹെൻറി, ലാബ് റേയ്സ് കോട്ടയത്തുകടവ്"},
  {"prize_no": "74th Prize", "prize_item": "WASHING MACHINE", "display_sponsor": "ചക്കിയഴികത്ത് പരേതനായ ജെയിംസിന്റെ സ്മരണയ്ക്കായ് കുടുംബാംഗങ്ങൾ", "origin_sponsor": "ചക്കിയഴികത്ത് പരേതനായ ജെയിംസിന്റെ സ്മരണയ്ക്കായ് കുടുംബാംഗങ്ങൾ"},
  {"prize_no": "75th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. റോയി ടൈറ്റസ് വിളയിൽ കിഴക്കേതിൽ", "origin_sponsor": "ശ്രീ. റോയി ടൈറ്റസ് വിലയിൽ കിഴക്കേതിൽ"},
  {"prize_no": "76th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "മരിയ കുടുംബശ്രീ കോട്ടയത്ത് കടവ്", "origin_sponsor": "മരിയ കുടുംബശ്രീ, കോട്ടയത്ത് കടവ്"},
  {"prize_no": "77th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ജോസ് മണ്ണ്കുഴി JK Catering Service Mathilil", "origin_sponsor": "ശ്രീ. ജോസ് മണ്ണ്കുഴി JK Catering Service"},
  {"prize_no": "78th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീമതി. കലാ ജെർലിൻ, ജിജോ ഡെയ്ൽ", "origin_sponsor": "ശ്രീമതി. കലാ ജെർലിൻ, ജിജോ ഡെയ്ൽ"},
  {"prize_no": "79th Prize", "prize_item": "CEILING FAN", "display_sponsor": "ശ്രീ. അശോകൻ, ന്യൂ ലൈറ്റ് ഇലക്ട്രിക്കൽസ്, മതിലിൽ", "origin_sponsor": "ശ്രീ. അശോകൻ, ന്യൂ ലൈറ്റ് ഇലക്ട്രിക്കൽസ് മതിലിൽ"},
  {"prize_no": "80th Prize", "prize_item": "GAS STOVE", "display_sponsor": "ശ്രീ. കെവിൻ ഐസക്ക് പോൾ കണ്ടച്ചംകുളം", "origin_sponsor": "പോൾ അലോഷ്യസ് അഭ്യുദകാംക്ഷി"},
  {"prize_no": "81st Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. അലക്സ് തിമോത്തിയോസ് ലേക് ഓഫ് അൽ സൈമ, മതിലിൽ", "origin_sponsor": "ശ്രീ. അലക്സ് തിമോത്തിയോസ് ലേക് ഓഫ് അൽ സൈമ, മതിലിൽ"},
  {"prize_no": "82nd Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ", "origin_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ"},
  {"prize_no": "83rd Prize", "prize_item": "GAS STOVE", "display_sponsor": "ട്രസ്റ്റ് മെമ്പർ", "origin_sponsor": "ശ്രീ. അഭയൻ ക്ലീറ്റ്സ് തൈവിളയിൽ"},
  {"prize_no": "84th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. റോമാൻ തോബിയാസ് PWD പുതുവൽ", "origin_sponsor": "ശ്രീ. റോമാൻ തോബിയാസ് PWD പുതുവൽ"},
  {"prize_no": "85th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീമതി. കലാ ജോർജ് ചരുവിള വീട്", "origin_sponsor": "ശ്രീമതി. കലാ ജോർജ് ചരുവിള വീട്"},
  {"prize_no": "86th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "മന്ന സ്റ്റോർ, കോട്ടയത്ത് കടവ്", "origin_sponsor": "മന്ന സ്റ്റോർ, കോട്ടയത്ത് കടവ്"},
  {"prize_no": "87th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ഡാനി യേശുദാസ് ചാരുംമൂട്", "origin_sponsor": "ശ്രീ. ഡാനി യേശുദാസ്, ചാരുംമൂട്"},
  {"prize_no": "88th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീ. ആന്റണി നിക്കോളാസ് കല്ലുവിളയിൽ, പ്രാക്കുളം", "origin_sponsor": "ശ്രീ. ആന്റണി നിക്കോളാസ് കല്ലുവിളയിൽ . പ്രാക്കുളം"},
  {"prize_no": "89th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോയി സിറിൽ, അനുഗ്രഹ ഭവൻ", "origin_sponsor": "ശ്രീ. ജോയി സിറിൽ, അനുഗ്രഹ ഭവൻ"},
  {"prize_no": "90th Prize", "prize_item": "INDUCTION STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ജയൻ ജോൺ അഭ്യുദകാംക്ഷി"},
  {"prize_no": "91st Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീമതി. മഞ്ജു സന്തോഷ്, ഏയ്ഞ്ചൽസ് ബ്യൂട്ടി പാർലർ കോൺഗ്രസ് ഭവനു സമീപം കൊല്ലം", "origin_sponsor": "ശ്രീമതി. മഞ്ജു സന്തോഷ്, ഏയ്ഞ്ചൽസ് ബ്യൂട്ടി പാർലർ കോൺഗ്രസ് ഭവനു സമീപം കൊല്ലം"},
  {"prize_no": "92nd Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീമതി. എൽസാ സാമുവൽ മേലയിൽ കടയിൽ", "origin_sponsor": "ശ്രീമതി. എൽസാ സാമുവൽ, മേലയിൽ കടയിൽ"},
  {"prize_no": "93rd Prize", "prize_item": "CEILING FAN", "display_sponsor": "ശ്രീ. ബെർണാഡ് വിൻസെന്റ് സണ്ണി ഡെയിൽ", "origin_sponsor": "ശ്രീ. ബെർണാഡ് വിൻസെന്റ്, സണ്ണി ഡെയിൽ"},
  {"prize_no": "94th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. മനു ഫ്രാൻസിസ് കിഴക്കേവിള പുതുവൽ", "origin_sponsor": "ശ്രീ. മനു ഫ്രാൻസിസ്, കിഴക്കേവിള പുതുവൽ"},
  {"prize_no": "95th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "Agnal das. Kanayil അഭ്യുദകാംക്ഷി"},
  {"prize_no": "96th Prize", "prize_item": "CYCLE", "display_sponsor": "പരേതയായ റീത്താ ക്രിസ്സിയുടെ സ്മരണയ്ക്കായ് ചക്കിയഴികത്ത് രാജിഭവനിൽ കുടുംബാംഗങ്ങൾ", "origin_sponsor": "പരേതയായ റീത്താ ക്രിസ്സിയുടെ സ്മരണയ്ക്കായ് ചക്കിയഴികത്ത് രാജിഭവനിൽ കുടുംബാംഗങ്ങൾ"},
  {"prize_no": "97th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ഇമ്മാനുവൽ കോട്ടേജിൽ ജോൺസന്റെ സ്മരണയ്ക്കായി ബിനോയ് ജോൺസൺ", "origin_sponsor": "ശ്രീ. ബിനോയി ജോൺസൺ, ഇമ്മാനുവെൽ കോട്ടേജ്"},
  {"prize_no": "98th Prize", "prize_item": "PEDESTAL FAN", "display_sponsor": "ശ്രീ. ബെൻസൺ വിൽഫ്രഡ് സങ്കീർത്തനം", "origin_sponsor": "ശ്രീ. ബെൻസൺ വിൽഫ്രഡ്, സങ്കീർത്തനം"},
  {"prize_no": "99th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ", "origin_sponsor": "ശ്രീമതി. ഗ്രയ്ന മേരിജോൺ, എയ്മി മേരിജോൺ മേലയിൽ"},
  {"prize_no": "100th Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "ശ്രീമതി. ഷേർളി ജോസഫ് ജ്വാലാസ് പതിനെട്ടാംപടി", "origin_sponsor": "ശ്രീമതി. ഷേർളി ജോസഫ് ജ്വാലാസ് പതിനെട്ടാംപടി"},
  {"prize_no": "101st Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. വിൽസൺ ജോൺ കല്ലറയ്ക്കൽ", "origin_sponsor": "ശ്രീ. വിൽസൺ ജോൺ കല്ലറയ്ക്കൽ"},
  {"prize_no": "102nd Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "കിഴക്കേവിള പുതുവലിൽ പരേതനായ ദാവീദ് ജോസെഫിന്റെ സ്മരണയ്ക്കായ് ശ്രീ റോമാരിയോ ജോസഫ്", "origin_sponsor": "കിഴക്കേവിള പുതുവലിൽ പരേതനായ ദാവീദ് ജോസെഫിന്റെ സ്മരണയ്ക്കായ് ശ്രീ റോമാരിയോ ജോസഫ്"},
  {"prize_no": "103rd Prize", "prize_item": "1 BAG RICE (50 Kg)", "display_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്", "origin_sponsor": "പള്ളിമുറ്റം ബ്രദേഴ്സ്"},
  {"prize_no": "104th Prize", "prize_item": "INDUCTION STOVE", "display_sponsor": "ശ്രീ. ഹന്ന രൂപ് മെൽവിൻ പാദുവാ", "origin_sponsor": "ശ്രീ. ഹന്ന രൂപ് മെൽവിൻ പാദുവാ"},
  {"prize_no": "105th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. ജോൺസൺ വിൽഫ്രഡ് ജെ എം ജെ വില്ല.", "origin_sponsor": "ശ്രീ. ജോൺസൺ വിൽഫ്രഡ് ജെ എം ജെ വില്ല."},
  {"prize_no": "106th Prize", "prize_item": "INDUCTION STOVE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "മേരി ദാസൻ കലാടിയം കടവൂർ അഭ്യുദകാംക്ഷി"},
  {"prize_no": "107th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ട്രസ്റ്റ് മെംബേഴ്സ് Pauline"},
  {"prize_no": "108th Prize", "prize_item": "ELECTRIC KETTLE", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "UNKNOWN TRUST"},
  {"prize_no": "109th Prize", "prize_item": "TROLLEY BAG", "display_sponsor": "ഒരു അഭ്യുദയകാംക്ഷി", "origin_sponsor": "ട്രസ്റ്റ് മെംബേഴ്സ് Pauline"},
  {"prize_no": "110th Prize", "prize_item": "CYCLE", "display_sponsor": "ശ്രീ. മാനുവൽ പത്രോസ് മണിമന്ദിരം", "origin_sponsor": "ശ്രീ. മാനുവൽ പത്രോസ് മണിമന്ദിരം"},
  {"prize_no": "111th Prize", "prize_item": "FRIDGE (DOUBLE DOOR)", "display_sponsor": "ശ്രീ. ബിജു ഗ്രിഗറി, മേലയിൽ", "origin_sponsor": "ശ്രീ. ബിജു ഗ്രിഗറി, മേലയിൽ"},
];
