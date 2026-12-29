// Fictional assignments use public places from the city data as landmarks.
export const PLACES = {
  wash:{name:'Автомойка',x:-279.7,z:527.8},
  post:{name:'Почтамт на Дементьева',x:-665.2,z:-165.4},
  cafe:{name:'Кафе в «Галактике»',x:-500,z:621},
  bakery:{name:'Пекарня «Колос»',x:-728.4,z:115},
  square:{name:'Юбилейная площадь',x:101.9,z:-60.5},
  clinic:{name:'Пункт приёма на Ярославской',x:-618.5,z:-958.2},
  incident:{name:'Учебный очаг у сервисной площадки',x:58.2,z:-262.8},
  lawn:{name:'Газон у Воскресенского собора',x:-96.8,z:-674},
  stationery:{name:'Канцелярский магазин на Моторостроителей',x:-819.3,z:333.3},
};

export const JOBS = {
  wash:{name:'Автомойка',description:'Очистите кузов машины клиента.',pay:240,bonus:40,seconds:180,stages:[{place:'wash',action:'wash'}]},
  courier:{name:'Курьер',description:'Заберите посылку и доставьте её в кафе.',pay:300,bonus:60,seconds:210,stages:[{place:'post',action:'parcel-pickup'},{place:'cafe',action:'parcel-drop'}]},
  taxi:{name:'Таксист',description:'Заберите пассажира и довезите его до площади.',pay:360,bonus:70,seconds:240,vehicle:'taxi',stages:[{place:'bakery',action:'passenger-pickup'},{place:'square',action:'passenger-drop'}]},
  ambulance:{name:'Скорая помощь',description:'Заберите пациента и доставьте его в пункт приёма.',pay:440,bonus:80,seconds:270,vehicle:'ambulance',stages:[{place:'cafe',action:'patient-pickup'},{place:'clinic',action:'patient-drop'}]},
  fire:{name:'Пожарная служба',description:'Выезжайте на учебный вызов и завершите тушение.',pay:420,bonus:80,seconds:240,vehicle:'fire',stages:[{place:'incident',action:'fire'}]},
  lawn:{name:'Благоустройство',description:'Подстригите газон на городской территории.',pay:260,bonus:45,seconds:180,stages:[{place:'lawn',action:'mow'}]},
};

// Earnings and prices are tuned for a compact game economy.
for(const job of Object.values(JOBS)){job.pay*=10;job.bonus*=10;}

export const STORY = [
  {title:'Первый заказ',job:'wash',brief:'Вера собирает команду для городского праздника. Машина с выставочными материалами вся в грязи. Подготовьте её к встрече.',end:'Машина готова. Вера предлагает вам остаться в команде.',reward:100},
  {title:'Карты для гостей',job:'courier',brief:'Печатные карты города ждут на почтамте. Доставьте коробку в кафе, где волонтёры собирают наборы для гостей.',end:'Первые карты уже у волонтёров. На площади ждут экскурсовода.',reward:150},
  {title:'Экскурсия начинается',job:'taxi',brief:'Экскурсовод опаздывает к встрече. Заберите его у пекарни и отвезите на Юбилейную площадь.',end:'Экскурсовод успел к началу. Вера просит помочь дежурной бригаде.',reward:180},
  {title:'Дежурный рейс',job:'ambulance',brief:'У кафе человеку стало плохо. Возьмите машину скорой и доставьте пассажира в пункт приёма.',end:'Пациента приняли. Теперь можно вернуться к подготовке праздника.',reward:200},
  {title:'Учебная тревога',job:'fire',brief:'Перед праздником проходит учебный выезд пожарной службы. Доберитесь до площадки и завершите тренировку.',end:'Учение завершено. Площадка снова открыта для подготовки.',reward:200},
  {title:'Город готов',job:'lawn',brief:'Остался последний штрих. Приведите в порядок газон у собора к открытию праздника.',end:'Праздник начинается. Вера благодарит вас за помощь городу. Все работы доступны и дальше.',reward:250},
];
for(const chapter of STORY)chapter.reward*=10;

export const SHOP = [
  {id:'wash-kit',name:'Набор для мойки',description:'На мойке нужно очистить 3 участка вместо 5.',price:550},
  {id:'mow-kit',name:'Набор для газона',description:'На газоне остаётся 8 участков вместо 16.',price:600},
  {id:'taxi-terminal',name:'Терминал такси',description:'Доплата 20% за каждый рейс такси.',price:850},
  {id:'courier-bag',name:'Курьерская сумка',description:'Доплата 15% за доставку.',price:700},
  {id:'ferry-ticket',name:'Билет на паром',description:'Одна переправа. Билет расходуется при посадке.',price:60,consumable:true},
];
for(const item of SHOP)if(!item.consumable)item.price*=10;

export const ACTIONS = {
  wash:'Начать мойку',mow:'Подстричь газон',fire:'Завершить учебное тушение',
  'parcel-pickup':'Забрать посылку','parcel-drop':'Передать посылку',
  'passenger-pickup':'Посадить пассажира','passenger-drop':'Высадить пассажира',
  'patient-pickup':'Принять пациента','patient-drop':'Передать пациента',
};
