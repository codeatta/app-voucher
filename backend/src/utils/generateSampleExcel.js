const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const PNS_PPPK_ROWS = [
  [42, 'SETYO MASTUTI, S.Pd. ', 4411000],
  [27, 'GUNARYOKO, S.Kom.', 3624000],
  [10, 'JUWARIYAH, S.Pd, M.MPd', 2680000],
  [9, 'DIDIK JAKARIANTO,S.Pd', 2640000],
  [49, 'ASRI PUSPITA RINI, S.Pd., Gr.', 2579000],
  [62, 'BUDI KUNCORO', 2516000],
  [77, 'JOKO SUSILO', 2510000],
  [76, 'AMEYLIA PRIMA HARINING PRAJA', 2493000],
  [59, 'EKO WIJOYO', 2308000],
  [50, 'EVANIA KURNIAWATI, S.Pd', 2280000],
  [79, 'RIZA MAULANA, S.Pd', 2238000],
  [102, 'YUDI TRI SUSANTO', 2220000],
  [5, 'DJOKO SETYONO, SPd', 2175000],
  [80, 'FIRMAN ARYADHANI, S.Pd', 2095000],
  [101, 'HAPPY CHRISMANA DATU', 2040000],
  [68, 'RIAWAN', 1886000],
  [22, 'LUSIANY TRI WAHYU ASTUTI, S.Pd.', 1817000],
  [85, 'MEI ISTIYANINGTIYAS TUTI, S.Pd', 1754000],
  [26, 'BASUKI NURHADI PRABAWA, ST', 1736000],
  [81, 'ZUMARO QOIRUL NASIQIN, S.Kom', 1689000],
  [107, 'JONA TANAMA PRAMUDITA, S. SN', 1671000],
  [36, 'AGUS WIBOWO, S. Kom.', 1669000],
  [73, 'NURHASANAH ROHIM, S.Pd', 1665000],
  [104, 'DIAN ARIHASTA, S.Pd.', 1600000],
  [51, 'SEPTI WAHYUNINGTIAS, S.PD', 1470000],
  [65, 'DWIYONO ARIYADI, S.Kom', 1452000],
  [87, 'ULFA DIANA AKRIM, S.Pd.', 1446000],
  [82, 'SUTRIANI', 1442000],
  [105, 'YUHDA TRI AMBODO, S.Pd', 1440000],
  [67, 'SUGENG DARMAJI, S.Pd', 1372000],
  [38, 'ERFAN YUDIANTO, S.Pd.', 1345000],
  [94, 'RONI INDARYANTO, ST', 1320000],
  [119, 'FARIHA NUR LAILI, S.Pd', 1303000],
  [108, 'RHIYAN CHAHYA MUCTI, S. Pd', 1274000],
  [69, 'ANITA MAHARANI', 1260000],
  [28, 'YUDIANTO, S.Pd.', 1247000],
  [null, 'FITRI ARIFANDI, S.Pd', 1195000],
  [83, 'RIZMA DWI AMBARWATI', 1177000],
  [91, 'IRHAM TAJUDIN, S.Pd', 1177000],
  [112, 'MAYLINA WULANDARI', 1080000],
  [6, 'MURTI,S.Pd.', 1032000],
  [78, 'WIWING PRASETYO, S.T.', 1015000],
  [14, 'TUTIANI HERI NURHAYATI, ST', 988000],
  [75, 'PUTRI NUGRAINI', 986000],
  [21, 'FAJAR RIYANTO, S.Pd', 982000],
  [99, 'TENSILIA PUSPA SARI, S. Pd.', 969000],
  [66, 'ARIN KHOIRUL HIDAYAH, S.Si', 957000],
  [18, 'NUNUK DWI RAHMAWATI, S.Pd', 955000],
  [8, 'HADI SURJO WIDODO, S.Pd.', 922000],
  [106, 'AGUS QOIRUL AMIN, S.Pd', 909000],
  [100, 'DHINA ISWARASARI, S.Si.', 906000],
  [71, 'AMI WIJAYA, S.Pd', 892000],
  [89, 'ACHMAD FANNY FAUZI, S.Pd', 892000],
  [97, 'HERU SUPRAPTO, S.T', 859000],
  [110, 'HEPIE DAMAR PRIYO ADMOJO,S.PD.', 853000],
  [53, 'MUHAMMAD, S.Pd', 835000],
  [117, 'AHMAD SHOFI, S.Pd', 825000],
  [25, 'HENY RIAWANTI, S.Pd.', 810000],
  [92, 'MUHAMMAD ALI SHODIQ, S. Pd', 809000],
  [113, 'BAYU DADANG PRAKOSO, S.Pd.', 733000],
  [98, 'DWI MURDIANTO, SE', 732000],
  [44, 'NOVA DWI DEWANTORO, S.Pd.,Gr', 718000],
  [15, 'HANDAYANI, S.Pd.', 703000],
  [93, 'SITI ROUDLOTUL JANNAH', 701000],
  [70, 'EKO HIDAYAT RIDLO, S.T.', 700000],
  [109, 'HENDRA HERDIANTO, S.Pd', 679000],
  [39, 'MOHAN DWI SUTANTO, ST', 668000],
  [29, 'ADRIEN WINARJANTI, S.Pd.', 644000],
  [56, 'PUJI INDARI, A.Md.', 627000],
  [30, 'PUTHUT JATMIKO, S.Pd', 616000],
  [96, 'MARJI, S.T.', 610000],
  [34, 'SAMSUL ARIFIN, ST', 604000],
  [46, 'FITRI HARDIANTI, S.Pd.Gr', 600000],
  [115, 'ALVIRA SEFTY KURNIANA', 600000],
  [64, 'IVVA MUSLIHATIN', 578000],
  [111, 'ANGGA DWI SAPUTRO, S.T.', 559000],
  [35, "IIN MUNTI'AH, ST", 511000],
  [33, 'WAHYU SETIYANI, S.Pd', 480000],
  [90, 'ENY ARINI, S.Pd', 471000],
  [63, 'SLAMET EFENDI, S.T.', 469000],
  [40, 'HENDRO TRI TEGUH SUSILO, S.PD', 434000],
  [2, 'RUSDINI HARAHAP, S.Pd. M.MPd.', 402000],
  [4, 'Drs. BAMBANG SUWARNO, SST', 402000],
  [55, 'AGUNG SETIYO BUDI', 382000],
  [74, 'ANGGIT EKO PRASETYO', 374000],
  [43, 'ARIS DWI SUSANTO, S.Pd.', 300000],
  [88, 'ALVIN RIDHO PAMUNGKAS, S.Pd', 290000],
  [84, 'FITRIA RINDA HARDYANTI', 280000],
  [86, 'AWALI NATSIR SUMAHATTA', 199000],
  [48, 'ROKET IRAWAN, S.T', 197000],
  [103, 'AMIN SUHERWAN, S.PD.', 134000],
  [23, 'HERY HANDAYANI, S.Pd.', 120000],
  [47, 'PUSPITA ANDRIYANTI, S.T', 110000],
  [1, 'HERNING DANARWATI, S.Pd.', 100000],
  [114, 'FIDIAWATI, S.Pd', 100000],
  [3, 'FARIDA HANIM HANDAYANI, S.Pd. M.Pd', 90000],
  [19, 'AGUS SUCIPTO, S.Pd', 80000],
  [31, 'MARIA WAHYU WIJAYANTI, S.Psi.', 60000],
  [32, 'AYA NORMA PAWESTRI, S.Pd.', 60000],
  [37, 'TUTUT IIS RAHARDIYANTI, S.Pd', 60000],
  [41, 'LILIK LESTARI, S.Pd.', 60000],
  [61, 'AZIZ DARMANTO', 60000],
  [72, 'WAHYU UTOMO, S.Pd. Gr', 60000],
  [16, 'MUHAMMAD IHSAN, S.Ag.', 46000],
  [20, 'POERWANTARI TRI LESTARI, S.Pd.', 45000],
  [24, 'DWI PRASETYO, S.Pd', 28000],
  [118, 'YOGA RIZMA PRAPTAHASNA, S.Pd', 25000],
  [7, 'UDI PRAYOGI, SPd', 17000],
  [11, 'Dra. SRI WAHYUNI', 0],
  [12, 'OEDIYANANINGSIH, S.Pd.', 0],
  [13, 'NANIK NURYANTINI, S.Pd.', 0],
  [17, 'SIGIT WAHYUONO, S.Pd. M.MPd.', 0],
  [45, 'RIZKA MANDASARI, S.Pd.Gr', 0],
  [52, 'FERI WIJATMIKO, S.PD', 0],
  [54, 'SUPADMI', 0],
  [57, 'SUMARNI PUSPITANINGSIH', 0],
  [58, 'NIRA DRIMAWATI', 0],
  [60, 'MUSRINI', 0],
  [95, 'BRILLIANTINA CANDRADEWI', 0],
  [116, 'ENDAH INUGATI', 0],
];

const PPPK_PW_ROWS = [
  [12, 'NURSETYOADI SETYATINIKA', 1275000],
  [11, 'WAWAN APRIANTO', 1160000],
  [34, 'MAKSUM', 995000],
  [20, 'WALID AL MURAHMAN', 961000],
  [10, 'AZIZ PRAPTA DIRA', 846000],
  [40, 'ANDHIKA WIDHI DHARMA', 803000],
  [9, 'TRYDA JULYAN ERIANSYAH', 521000],
  [7, 'IWAN HERY CAHYONO', 515000],
  [13, 'CHOIRUL RIZAL RIFALDI', 504000],
  [51, "ZULFA ARIFATUS SYA'IDAH", 485000],
  [1, 'WASIS SAMBODO WINOTO,S.Pd', 468000],
  [31, 'WAHYUDI', 438000],
  [38, 'SURDIANTO', 386000],
  [8, 'BAHRUL ILMI ISMAWAN', 353000],
  [33, 'MUHAMMAD ANO BAIRUKI', 324000],
  [3, 'SELLYA HARWIN ARDUANA', 249000],
  [50, 'DIAH AYU NORA FRIDAYANTI', 242000],
  [6, 'BAGAS ANDI WIJAYA', 237000],
  [22, 'SUHENDRA SETIAWAN', 204000],
  [39, 'DITA ENDAH WIYATI PURWANINGTYAS', 200000],
  [41, 'RONI BAGUS WIDATMOKO', 198000],
  [48, 'FERAWATY AGUSTIN', 158000],
  [14, 'PUJI KHOIRUDIN', 146000],
  [19, 'ACHMAD CAMALLUDIN', 140000],
  [25, 'ARIF NURDIANSYAH', 135000],
  [29, 'ANANG PRIONO', 104000],
  [47, 'WINDA AVILIA', 96000],
  [4, "ANIKA NI'MATUN NISA", 70000],
  [26, 'JOKO WIDODO', 69000],
  [18, 'NOORTIKA PRIO BIGMANTORO', 34000],
  [28, 'ANDRI QOIRUL FAJAR', 11000],
  [2, 'NINDRIYA NAHRULITA', 0],
  [5, 'ERNY EKA SANTOSO', 0],
  [15, 'NANANG NURDIANTO', 0],
  [16, 'WINDAR HARTANTO', 0],
  [17, 'LULUT PRIYATNO', 0],
  [21, 'NYOTO WIONO', 0],
  [23, 'NUR PRASETYO', 0],
  [24, 'EKO SUKARYANTO', 0],
  [27, 'ISKANDAR', 0],
  [30, 'ANDY KUSDYANTO', 0],
  [32, 'MOCH HALIM', 0],
  [35, 'WIDHA GAYATRI ARDJONO', 0],
  [36, 'MUHAMMAD RIDHO CAHYONO', 0],
  [37, 'NUR LAILY ANDRIANI', 0],
  [42, 'DYA ROSSANTI', 0],
  [43, 'ABI SAKTI NURCAHYA', 0],
  [44, 'PURNOMO SIDI', 0],
  [45, 'MUHAMAD ZULKIFLI ALIANTOMY', 0],
  [46, 'PEBRITA DIANA SARI', 0],
  [49, 'RIAS NOOR KARTIKASARI', 0],
];

const NON_ASN_ROWS = [
  [9, 'ROSIATIMA,S.Pd', 990000],
  [10, 'SEPTIAN NUR AZIZ, S.Pd', 900000],
  [16, "YAN FA'IZAH ARIH SATITI, S.IP", 815000],
  [7, 'GENIV ISLAM FELANTRA, S.Pd', 801000],
  [5, 'MUHAMMAD FEBRI WARDIYANTO,S.Pd', 800000],
  [30, 'SETIAWAN JOKO PRAKOSO', 790000],
  [3, 'MUHAMMAD BADRUL FUADI, S.Pd', 764000],
  [13, 'ALFIAN ARDI PRATAMA', 737000],
  [6, 'MUHAMMAD HUSNURRIDLO AZ ZAINI, M.Pd', 666000],
  [12, 'SULISTIKA DINA ABSARI, S.Pd', 600000],
  [17, 'GANESHA  RYKO ARDIYANSYAH', 582000],
  [26, 'DWIKI ISTIGHFARULLOH PRANA MUKTI, A.Md. Kom ', 510000],
  [27, 'MUHAMMAD ADRIEN RIFKYANSYAH ', 510000],
  [1, 'MUHAMMAD HAFIZ NURDIYAT HARAHAP, S. Pd', 436000],
  [29, 'ROHMAT SAIFUL ANWAR ', 420000],
  [15, 'IFA AFIFAH DIANAWATI, S.Pd', 366000],
  [28, 'MUHAMMAD IQBAL RIZKY ADI PUTRA', 355000],
  [18, 'ALIFIA BAYU AJI SAPUTRA', 349000],
  [20, 'WIDURA PRAYOGI, S.I Pust', 309000],
  [22, 'AGUS DWI CAHYONO', 259000],
  [25, 'MUHAMMAD SUFWAN AZIS ', 252000],
  [11, 'RISKY KRISTYANTO, S.Pd', 201000],
  [19, 'RIZKI FUTTAQI RIDHO', 176000],
  [8, 'STEVEN YOGA PRATAMA, S.Pd', 175000],
  [23, 'TANGGUH ANGGORO MUKTI ', 127000],
  [2, 'MAJID NAHARA, S.Pd', 0],
  [4, 'VIRA RIDHO HIDAYATI, S,Pd', 0],
  [14, 'PIEGI ALFIAN DEVA DANUARTA', 0],
  [21, 'FERRY ARDIANSYAH', 0],
  [24, 'FIRDA ARIANI ALIM PUTRI, S.Kom ', 0],
];

function buildSheetAOA(title, rows) {
  let sumGross = 0;
  let sumTax = 0;
  let sumNet = 0;

  const dataRows = rows.map(([no, nama, gross]) => {
    const tax = Math.round(gross * 0.25);
    const net = gross - tax;
    sumGross += gross;
    sumTax += tax;
    sumNet += net;
    return [no, nama, gross, null, tax, net];
  });

  return [
    [title, null, null, null, null, null],
    ['s.d NOVEMBER 2026', null, null, null, null, null],
    ['No. ', 'Nama ', 'Sisa Voucher ', null, 'Operasional & Pajak', 'Saldo'],
    ...dataRows,
    ['JUMLAH ', null, sumGross, null, sumTax, sumNet],
    [null, null, null, null, null, null],
    [null, 'Ponorogo, 09 November 2026', null, null, null, null],
    [null, 'Admin Unit Produksi ', null, null, null, null],
    [null, null, null, null, null, null],
    [null, null, null, null, null, null],
    [null, null, null, null, null, null],
    [null, '( WINDA AVILIA, S.E. )', null, null, null, null],
  ];
}

function generateSampleWorkbookBuffer() {
  const wb = XLSX.utils.book_new();
  const sheets = [
    { name: 'PNS & PPPK', title: 'SISA VOUCHER PNS & PPPK ', rows: PNS_PPPK_ROWS },
    { name: 'PPPK PW', title: 'SISA VOUCHER PPPK PARUH WAKTU ', rows: PPPK_PW_ROWS },
    { name: 'NON ASN', title: 'SISA VOUCHER PPPK NON ASN ', rows: NON_ASN_ROWS },
  ];

  for (const s of sheets) {
    const aoa = buildSheetAOA(s.title, s.rows);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 40 },
      { wch: 16 },
      { wch: 4 },
      { wch: 20 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

if (require.main === module) {
  const outDir = path.resolve(__dirname, '../../sample-data');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'DATA SISA VOUCHER GURU & KARYAWAN.xlsx');
  const buf = generateSampleWorkbookBuffer();
  fs.writeFileSync(outFile, buf);
  console.log('Sample Excel berhasil dibuat:', outFile);
}

module.exports = {
  generateSampleWorkbookBuffer,
};
