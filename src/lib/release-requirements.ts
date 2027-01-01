import type { LatestRelease, ReleaseAsset } from "./releases";

// Release-scoped packaging facts; this is not an unverified OS support matrix.
export const REQUIREMENTS_GUIDE_PATH = "/docs/system-requirements";
export const VERIFICATION_GUIDE_PATH = "/docs/verify-download";
export const packageRequirements: Record<
  string,
  {
    windows: string;
    macos: string;
    linux: string;
    notes: string[];
  }
> = {
  "v2.3.1": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "The macOS minimum is a package requirement. An installer matching your processor does not confirm readiness for a particular round.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v4.0.0": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "The macOS minimum is a package requirement. An installer matching your processor does not confirm readiness for a particular round.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v4.0.1": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "The macOS minimum is a package requirement. An installer matching your processor does not confirm readiness for a particular round.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v6.0.0": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "The Windows installers are not code-signed, so SmartScreen may show “Windows protected your PC”. Check the file’s SHA-256 first, then choose More info and Run anyway.",
      "macOS 12 is the oldest version the app installs on. Installing does not mean the computer passes the round’s checks, so run the readiness check on Home.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v6.2.3": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "On Ubuntu or Debian, install all system updates first. The DEB asks for WebKitGTK 2.40 or newer, which Ubuntu 22.04 gets with its updates. If it says that something is missing, run: sudo apt update && sudo apt --fix-broken install",
      "The Windows installers are not code-signed, so SmartScreen may show “Windows protected your PC”. Check the file’s SHA-256 first, then choose More info and Run anyway.",
      "macOS 12 is the oldest version the app installs on. Installing does not mean the computer passes the round’s checks, so run the readiness check on Home.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v6.3.0": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "On Ubuntu or Debian, install all system updates first. The DEB asks for WebKitGTK 2.40 or newer, which Ubuntu 22.04 gets with its updates. If it says that something is missing, run: sudo apt update && sudo apt --fix-broken install",
      "The Windows installers are not code-signed, so SmartScreen may show “Windows protected your PC”. Check the file’s SHA-256 first, then choose More info and Run anyway.",
      "macOS 12 is the oldest version the app installs on. Installing does not mean the computer passes the round’s checks, so run the readiness check on Home.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
  "v6.3.1": {
    windows: "Intel / AMD 64-bit · EXE or MSI",
    macos: "macOS 12 or later · Apple silicon or Intel",
    linux: "Intel / AMD 64-bit · DEB, RPM or AppImage",
    notes: [
      "On Ubuntu or Debian, install all system updates first. The DEB asks for WebKitGTK 2.40 or newer, which Ubuntu 22.04 gets with its updates. If it says that something is missing, run: sudo apt update && sudo apt --fix-broken install",
      "The Windows installers are not code-signed, so SmartScreen may show “Windows protected your PC”. Check the file’s SHA-256 first, then choose More info and Run anyway.",
      "macOS 12 is the oldest version the app installs on. Installing does not mean the computer passes the round’s checks, so run the readiness check on Home.",
      "The Windows installer may need internet access to install Microsoft Edge WebView2. Managed computers may need administrator assistance.",
      "Linux package availability does not establish compatibility with every distribution or desktop environment. Confirm your distribution, version and display session with your organizer.",
      "A tested Windows-version and Linux-distribution support list, and minimum memory/storage requirements, have not been published here. Confirm these before choosing a device for a round.",
    ],
  },
};
// Audited installer identities from docs/release-integrity-v2.3.1.json.
// Only the compact facts needed for matching are part of the public bundle.
type ReviewedInstaller = Pick<
  ReleaseAsset,
  "id" | "label" | "size" | "sha256" | "architecture"
> & {
  platform: "windows" | "linux" | "macos";
  slot: string;
};
const reviewedV231Installers: readonly ReviewedInstaller[] = [
  {
    platform: "windows",
    slot: "msi",
    id: 620889677,
    label: "AMS.Access_2.3.1_x64_en-US.msi",
    size: 9150464,
    sha256: "d8cac0377ba07871f85b1d8e6a173d83e3d80015510f9972587ba7017f4dce5a",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 620889678,
    label: "AMS.Access_2.3.1_x64-setup.exe",
    size: 7613680,
    sha256: "4b29528da41666d59cc0a202e7e00a3c8b909a407b4ab3fe2192098c32beb60e",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 620889636,
    label: "AMS.Access_2.3.1_amd64.AppImage",
    size: 86985208,
    sha256: "7f51c2f9b58f8881aa881bdff69fd0620e86a0b7dc543517fc39262637876cd2",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 620889643,
    label: "AMS.Access_2.3.1_amd64.deb",
    size: 9001878,
    sha256: "209746ce0c9c9ae93228f7aa2051e4178acbc57f158ff87dea9c529d01280c36",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "rpm",
    id: 620889637,
    label: "AMS.Access-2.3.1-1.x86_64.rpm",
    size: 9001238,
    sha256: "5cdc4fe221778509772cd22bd00ad9710a75b2685211481bdd116f2b84c18f55",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 620893350,
    label: "AMS.Access_2.3.1_aarch64.dmg",
    size: 10020521,
    sha256: "d5baddd65df054ed87a5bf79802ccdf5fbb7bd9e42614c2989a2733f07f6a7b8",
    architecture: "arm64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 620890562,
    label: "AMS.Access_2.3.1_x64.dmg",
    size: 10552426,
    sha256: "07f453146b2d66d5974bcdaaa34ca32ea396b0757b53ff3fff41332654c496f4",
    architecture: "x64",
  },
];

const reviewedV400Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 663717522,
    label: "AMS.Access-4.0.0-1.x86_64.rpm",
    size: 14719657,
    sha256: "d1e4607547a7707db3a7ea3cd599fa5761d43d71bf79e101a8984e7173673505",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 663717582,
    label: "AMS.Access_4.0.0_aarch64.dmg",
    size: 15419028,
    sha256: "8395add210790455470f0be92d0b6dd35784d02ab2c485735204af24dd2dbabe",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 663717525,
    label: "AMS.Access_4.0.0_amd64.AppImage",
    size: 103721464,
    sha256: "f4faaa0cf95f8b5793ca6e460912c8453b5b1836b46f035fc6ebd497912b9f76",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 663717523,
    label: "AMS.Access_4.0.0_amd64.deb",
    size: 14713866,
    sha256: "cf238d950e3f1276369033867a0e15c4fb399f2e05ac4f39bb9e5ce9ef043466",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 663716945,
    label: "AMS.Access_4.0.0_x64-setup.exe",
    size: 13316626,
    sha256: "5863fa77b89a4011fd8e0c2b5232f1f582b137c9de3d26e15aa68cdea7c0e7d3",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 663720148,
    label: "AMS.Access_4.0.0_x64.dmg",
    size: 15989403,
    sha256: "2bf10c74423b2c067c6abbf692749cd2c02977f2953bfedb84be84f88bbcc4b3",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 663716950,
    label: "AMS.Access_4.0.0_x64_en-US.msi",
    size: 14888960,
    sha256: "24ba896c38812f23b7134f28617f7566c7e7e9157f4cb24bd536d7c19d1b699e",
    architecture: "x64",
  },
];

const reviewedV401Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 664857946,
    label: "AMS.Access-4.0.1-1.x86_64.rpm",
    size: 14733280,
    sha256: "f21ce6a667da251eee99ad758679ea692020d1ff3e539292cd4e4eb9fac2e655",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 664847341,
    label: "AMS.Access_4.0.1_aarch64.dmg",
    size: 15416222,
    sha256: "902143bd256f07a181f72ce5b0458e87d7d237acbbc5d81180f74bed786c652c",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 664857945,
    label: "AMS.Access_4.0.1_amd64.AppImage",
    size: 103741944,
    sha256: "fb05eaf169b39d78325f55734a1f5a622877db24fcdcf2164ec2253cb16b42cf",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 664857943,
    label: "AMS.Access_4.0.1_amd64.deb",
    size: 14727180,
    sha256: "3edd2debaa08f2776676669dee5d1ff64b7c6eab2257d9a22b84ccfe6b184f63",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 664853529,
    label: "AMS.Access_4.0.1_x64-setup.exe",
    size: 13315454,
    sha256: "ccb96501c8273d5668b0d72aba73aeb199d60f9bb686b526239bf2723146c055",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 664858382,
    label: "AMS.Access_4.0.1_x64.dmg",
    size: 16003148,
    sha256: "980f8a0735f61dfabccca4d68bc48407ce43996567f5a0f448bf20803b989fe4",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 664853531,
    label: "AMS.Access_4.0.1_x64_en-US.msi",
    size: 14888960,
    sha256: "7bf8d8e3a1ab4bb388c2d8e3a499d5b2ede10065cd11e32fc975f63032007115",
    architecture: "x64",
  },
];

const reviewedV600Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 892798323,
    label: "AMS.Access-6.0.0-1.x86_64.rpm",
    size: 25139873,
    sha256: "2af7a40bb47fbee3e6a317dca078aa773da48291fc6d766922fe2f17d0b82b38",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 894934045,
    label: "AMS.Access_6.0.0_aarch64.dmg",
    size: 25303750,
    sha256: "c51ceb344af4b870729c5c5d0dd376447f98df0e976b77b8762a3d4a93311134",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 892798320,
    label: "AMS.Access_6.0.0_amd64.AppImage",
    size: 150559224,
    sha256: "52c891b84c37ff4222ef6f162fc592531ae105e91dbf731fe9db8810d3f9c65f",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 892798321,
    label: "AMS.Access_6.0.0_amd64.deb",
    size: 25133094,
    sha256: "e46cb319e76ff9df5994916b2101cb7d49606684944e14c6d2f48beb855736bd",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 892811597,
    label: "AMS.Access_6.0.0_x64-setup.exe",
    size: 23172595,
    sha256: "8edb54e862508cf44ae851d76346325155a659b8a93111dca405e6b33259b99f",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 892817367,
    label: "AMS.Access_6.0.0_x64.dmg",
    size: 25941940,
    sha256: "77c1ba4ace017981d617e4995adc444a78bde46625544344ae8d760f16370e79",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 892811603,
    label: "AMS.Access_6.0.0_x64_en-US.msi",
    size: 24760320,
    sha256: "94dc31f387d36978a0ed7e5a5d189a1a4444b3676dd5bcf5aecf64deef8a7de0",
    architecture: "x64",
  },
];

const reviewedV601Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 897839913,
    label: "AMS.Access-6.0.1-1.x86_64.rpm",
    size: 25140831,
    sha256: "6b145799c5a5eb71a831351e55b63b194cadc33b13f9107085047f91e54b59cf",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 897999961,
    label: "AMS.Access_6.0.1_aarch64.dmg",
    size: 25304242,
    sha256: "b137376c662c007c79b963ddee668f128801fba00a2368ad2afb1c06d35a4371",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 897839912,
    label: "AMS.Access_6.0.1_amd64.AppImage",
    size: 150559224,
    sha256: "178bddfbe58a263c2a9e4e41f61025cd44204863d1959f5069c5d91064825c27",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 897839909,
    label: "AMS.Access_6.0.1_amd64.deb",
    size: 25131104,
    sha256: "a21e2e35a32bb4187d64304c730049cbf9b68ff7fcc311b32a2eb36ff97fc606",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 897821190,
    label: "AMS.Access_6.0.1_x64-setup.exe",
    size: 23173823,
    sha256: "505c500c53edb0666228a822b39bd521148846db4067f23c9f2dcd14a38053ab",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 897890710,
    label: "AMS.Access_6.0.1_x64.dmg",
    size: 25942731,
    sha256: "86d03890d9b79d913a99e11390143d61999194584101907670a8e2a32aa7a065",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 897821188,
    label: "AMS.Access_6.0.1_x64_en-US.msi",
    size: 24764416,
    sha256: "181a0294ce8b31575d4088be6e8aff8c2652c68c7e44c5b97f388ffa8261d263",
    architecture: "x64",
  },
];

const reviewedV610Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 932534630,
    label: "AMS.Access-6.1.0-1.x86_64.rpm",
    size: 26032127,
    sha256: "121c4b5e48106dbf5b8d927ef60a99059fe814241634a7f231ee443f2bede548",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 932533020,
    label: "AMS.Access_6.1.0_aarch64.dmg",
    size: 25964583,
    sha256: "bfb265922e8d132d1e4648c639a532ee6df3a012de0d76c8355bfe15851db7dc",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 932534624,
    label: "AMS.Access_6.1.0_amd64.AppImage",
    size: 151714296,
    sha256: "daccea7a5ba97e53d956d37c3f1b50b74d1389ad4902339e52e02d43be5bbe78",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 932534622,
    label: "AMS.Access_6.1.0_amd64.deb",
    size: 26021886,
    sha256: "d559ad5e7bfd3da411ce98af8c7e981339816b73be1e4b62ef9283a599dc5b80",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 932518651,
    label: "AMS.Access_6.1.0_x64-setup.exe",
    size: 23652047,
    sha256: "4544bb65b3ffb6da031bf031bac3697db8cbcd24782b855e5e7007dd4b435bcf",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 932531988,
    label: "AMS.Access_6.1.0_x64.dmg",
    size: 26676348,
    sha256: "e75270c671b7579d4d0a7a95d71a59c8c2831c0a0eb5b3a298bc199249718daa",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 932518652,
    label: "AMS.Access_6.1.0_x64_en-US.msi",
    size: 25509888,
    sha256: "f5e55d83e89b449637f8be0b7a4a79fe2e49e91d5594560fb371cb829b46095c",
    architecture: "x64",
  },
];

const reviewedV611Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 936438035,
    label: "AMS.Access-6.1.1-1.x86_64.rpm",
    size: 26039075,
    sha256: "7765f31c9bdb89952157ae018d711adec55519bdef7efa5d04c53ef98ea4f70f",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 936477265,
    label: "AMS.Access_6.1.1_aarch64.dmg",
    size: 26019637,
    sha256: "e136153f027d09de3c0f131eb542d883f7e9ee25869b5c6e541ebf15c4783e2b",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 936438037,
    label: "AMS.Access_6.1.1_amd64.AppImage",
    size: 151718392,
    sha256: "a261655d96569e138565e63f05eee01a2b7d2419344fd86d573484fe4ed848b0",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 936438033,
    label: "AMS.Access_6.1.1_amd64.deb",
    size: 26029504,
    sha256: "ff30e70696b87a10af9703abf5947ddc77799d5076264520d5fd2b24c968c57f",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 936437288,
    label: "AMS.Access_6.1.1_x64-setup.exe",
    size: 23667495,
    sha256: "b80d3448de8f535e46e786d78f22841a53aa2bd57e08aab8118d894ba9333675",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 936498059,
    label: "AMS.Access_6.1.1_x64.dmg",
    size: 26706246,
    sha256: "73b44cdf3b426cf7b56377a3f68d6277f777c7094bece10b4ccb917686eff2b2",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 936437284,
    label: "AMS.Access_6.1.1_x64_en-US.msi",
    size: 25526272,
    sha256: "22c3c84b338ab769166c919fb80cf588fab1c8a9ad935aaf1dc3c99be9757723",
    architecture: "x64",
  },
];

const reviewedV612Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 941198749,
    label: "AMS.Access-6.1.2-1.x86_64.rpm",
    size: 26100791,
    sha256: "fa1827d6b58abfca06ad4f650c61da984c7729be145449e6914bdfc2f866fff8",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 941198750,
    label: "AMS.Access_6.1.2_aarch64.dmg",
    size: 26067233,
    sha256: "fdb9b99f6abc8e0566f3ed71e9bd86624d4a54bcf269cf91df15a032448c3f06",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 941198739,
    label: "AMS.Access_6.1.2_amd64.AppImage",
    size: 151771640,
    sha256: "0a8cb0a12f393cd969fd0a765dfdd6663a034d04cc7cdc4ec785c56994e9be5b",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 941198746,
    label: "AMS.Access_6.1.2_amd64.deb",
    size: 26091878,
    sha256: "039db807f0d11ec7c34eb01cca47cd6d9757d25d735a10c70cbc1d2c5a47046a",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 941198737,
    label: "AMS.Access_6.1.2_x64-setup.exe",
    size: 23717140,
    sha256: "619b175a90480a3a44b6270623a3c8dd529525022d90acef53b6c407fb6910d2",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 941198744,
    label: "AMS.Access_6.1.2_x64.dmg",
    size: 26761013,
    sha256: "cf0ef08c5a4b726d3bf8785f818fad13109b24a276aaba48a553287bc8487850",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 941198743,
    label: "AMS.Access_6.1.2_x64_en-US.msi",
    size: 25595904,
    sha256: "feae1be104cf911d6c1d8dfcd4625f557dcbca0913f72d0d4dce2690b6674154",
    architecture: "x64",
  },
];

const reviewedV623Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 952173001,
    label: "AMS.Access-6.2.3-1.x86_64.rpm",
    size: 26119955,
    sha256: "09bd8493a5a3c6935ab7a61790fca60ff2fa3acfdf41081734f1da3305eedce1",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 952173004,
    label: "AMS.Access_6.2.3_aarch64.dmg",
    size: 26085443,
    sha256: "fbd39dec7bb41fe3637cdfde2f15e65391ea3a7744b9ccc1665482988aa70054",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 952173002,
    label: "AMS.Access_6.2.3_amd64.AppImage",
    size: 151800312,
    sha256: "ee04ab7471a01ca656765705bdfe2dbe53ad8c823cdc3eaeb07a1ad8372f84a6",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 952173000,
    label: "AMS.Access_6.2.3_amd64.deb",
    size: 26109056,
    sha256: "937d98223835d8e1c0d088febd5d87dfd6a9c2d40d1b7235b54e90b05fed3080",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 952173006,
    label: "AMS.Access_6.2.3_x64-setup.exe",
    size: 23727245,
    sha256: "9c3f4a8cb20c062c21873bb1343c2c213b6d2d0d5c8dec55c2302b6bdbc3b0e8",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 952172975,
    label: "AMS.Access_6.2.3_x64.dmg",
    size: 26781298,
    sha256: "63cac52e9d4020a1c675ad74d13319e478d3f975cc0e57fc9f6dd7b4eafa3b95",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 952173008,
    label: "AMS.Access_6.2.3_x64_en-US.msi",
    size: 25612288,
    sha256: "516d1ffbcba46b1e7c12acc6cd7c795a706e19a26b04d3965f214d5832503dd6",
    architecture: "x64",
  },
];

const reviewedV630Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 966394429,
    label: "AMS.Access-6.3.0-1.x86_64.rpm",
    size: 26128001,
    sha256: "0b645c2156f3044c0cc624b12d4f5a441cab6f7243600d4880ee87baf304de87",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 966394428,
    label: "AMS.Access_6.3.0_aarch64.dmg",
    size: 26088597,
    sha256: "a10911a5e8497d80bf58ad69b8b8f0bc8d8009d451e71a849c2cb385d1c6f264",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 966394424,
    label: "AMS.Access_6.3.0_amd64.AppImage",
    size: 151804408,
    sha256: "f8ff2a95df454a192832072c02eb30dd528a36b0c773e30164f8178232067135",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 966394423,
    label: "AMS.Access_6.3.0_amd64.deb",
    size: 26116816,
    sha256: "87753873ec156d76850164141ffd79bf15bf8fa039c0c6f760dfc6ef2921f55e",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 966394426,
    label: "AMS.Access_6.3.0_x64-setup.exe",
    size: 23739273,
    sha256: "b02c1317d0a28f9f0b3bbf4f9f5cc4f4f94508144cefb55adcd6d5395fb3b8ca",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 966394433,
    label: "AMS.Access_6.3.0_x64.dmg",
    size: 26789668,
    sha256: "3aa7bf1f6c3feb33b45a4fbfe4ebd4c38870f25151ab17cb95336c7b70262a5d",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 966394427,
    label: "AMS.Access_6.3.0_x64_en-US.msi",
    size: 25624576,
    sha256: "8defd4f2a45e649fa72b76e1f949f29d0f7e81dccf3cde5bf7351ae800e3ab0e",
    architecture: "x64",
  },
];

const reviewedV631Installers: readonly ReviewedInstaller[] = [
  {
    platform: "linux",
    slot: "rpm",
    id: 978300702,
    label: "AMS.Access-6.3.1-1.x86_64.rpm",
    size: 26158769,
    sha256: "eae183c8dd3e1acf2547e61a480bf3ad592dc327b5e91df9a1fc67880a34b36e",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "arm64",
    id: 978300699,
    label: "AMS.Access_6.3.1_aarch64.dmg",
    size: 26111281,
    sha256: "07247e2523bcc5626aa29573528ce6fc82d4abf38ccaa6734ec952e14eaefa85",
    architecture: "arm64",
  },
  {
    platform: "linux",
    slot: "appimage",
    id: 978300698,
    label: "AMS.Access_6.3.1_amd64.AppImage",
    size: 151828984,
    sha256: "52a15c32fd332e242201c8e90354fe714bae000ca3e721d02e81466fdc7896d4",
    architecture: "x64",
  },
  {
    platform: "linux",
    slot: "deb",
    id: 978300692,
    label: "AMS.Access_6.3.1_amd64.deb",
    size: 26148582,
    sha256: "4f832c8a7830f2dce5b251f9fa9c463b07ff8391fc896367908df6af13e02bbd",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "exe",
    id: 978300695,
    label: "AMS.Access_6.3.1_x64-setup.exe",
    size: 23762843,
    sha256: "5764f5da6e277c0b030e3e22b655c7b470f29df166c95b76a9d7d48d4b27b667",
    architecture: "x64",
  },
  {
    platform: "macos",
    slot: "x64",
    id: 978300664,
    label: "AMS.Access_6.3.1_x64.dmg",
    size: 26802886,
    sha256: "89212ee2794f7b60540ee35335505b7dda7549f5b1d77857998b505574a21ac0",
    architecture: "x64",
  },
  {
    platform: "windows",
    slot: "msi",
    id: 978300693,
    label: "AMS.Access_6.3.1_x64_en-US.msi",
    size: 25661440,
    sha256: "0c3a35460cdae28aa4954d9fd741a9ec8ff59af92574957e961c9afafecf9f1a",
    architecture: "x64",
  },
];

type ReviewedRelease = {
  releaseId: number;
  requirements: (typeof packageRequirements)[string];
  installers: readonly ReviewedInstaller[];
};

/**
 * Registration is intentionally explicit. A version appears here only after
 * its immutable GitHub release and every exposed installer identity have been
 * reviewed. Unknown, draft, incomplete, or replaced releases fail closed.
 */
const reviewedReleases: Readonly<Record<string, ReviewedRelease>> = {
  "v2.3.1": {
    releaseId: 406470000,
    requirements: packageRequirements["v2.3.1"],
    installers: reviewedV231Installers,
  },
  "v4.0.0": {
    releaseId: 420029337,
    requirements: packageRequirements["v4.0.0"],
    installers: reviewedV400Installers,
  },
  "v4.0.1": {
    releaseId: 420358050,
    requirements: packageRequirements["v4.0.1"],
    installers: reviewedV401Installers,
  },
  "v6.0.0": {
    releaseId: 485555612,
    requirements: packageRequirements["v6.0.0"],
    installers: reviewedV600Installers,
  },
  "v6.0.1": {
    releaseId: 487023285,
    // Packaged exactly like 6.0.0: only the in-app privacy policy changed.
    requirements: packageRequirements["v6.0.0"],
    installers: reviewedV601Installers,
  },
  "v6.1.0": {
    releaseId: 495660052,
    // Same packages and the same oldest systems as 6.0.0.
    requirements: packageRequirements["v6.0.0"],
    installers: reviewedV610Installers,
  },
  "v6.1.1": {
    releaseId: 496544060,
    // Same packages and the same oldest systems as 6.0.0.
    requirements: packageRequirements["v6.0.0"],
    installers: reviewedV611Installers,
  },
  "v6.1.2": {
    releaseId: 497432526,
    // Same packages and the same oldest systems as 6.0.0.
    requirements: packageRequirements["v6.0.0"],
    installers: reviewedV612Installers,
  },
  "v6.2.3": {
    releaseId: 499504610,
    requirements: packageRequirements["v6.2.3"],
    installers: reviewedV623Installers,
  },
  "v6.3.0": {
    releaseId: 502740447,
    requirements: packageRequirements["v6.3.0"],
    installers: reviewedV630Installers,
  },
  "v6.3.1": {
    releaseId: 505385353,
    requirements: packageRequirements["v6.3.1"],
    installers: reviewedV631Installers,
  },
};

function matchesReviewed(
  asset: ReleaseAsset | undefined,
  reviewed: ReviewedInstaller,
) {
  return Boolean(
    asset &&
    asset.id === reviewed.id &&
    asset.label === reviewed.label &&
    asset.size === reviewed.size &&
    asset.sha256 === reviewed.sha256 &&
    asset.architecture === reviewed.architecture,
  );
}

export function requirementsFor(release?: LatestRelease | null) {
  if (!release) return undefined;
  const reviewedRelease = reviewedReleases[release.version];
  if (!reviewedRelease || release.id !== reviewedRelease.releaseId)
    return undefined;
  const reviewedInstallers = reviewedRelease.installers;

  // A version name alone is not evidence: a publisher can recreate a release
  // or replace an installer under the same tag. Any missing or changed file
  // leaves the requirements unconfirmed until the replacement is reviewed.
  for (const reviewed of reviewedInstallers) {
    const group = release[reviewed.platform] as Record<
      string,
      ReleaseAsset | undefined
    >;
    if (!matchesReviewed(group[reviewed.slot], reviewed)) return undefined;
  }
  for (const platform of ["windows", "linux", "macos"] as const) {
    for (const [slot, asset] of Object.entries(release[platform])) {
      if (!asset) continue;
      // macos.dmg is a compatibility alias for one of the two reviewed DMGs.
      if (platform === "macos" && slot === "dmg") {
        if (
          !reviewedInstallers.some(
            (reviewed) =>
              reviewed.platform === "macos" && matchesReviewed(asset, reviewed),
          )
        )
          return undefined;
      } else if (
        !reviewedInstallers.some(
          (reviewed) =>
            reviewed.platform === platform && reviewed.slot === slot,
        )
      ) {
        return undefined;
      }
    }
  }
  if (!release.macos.dmg) return undefined;
  return reviewedRelease.requirements;
}
