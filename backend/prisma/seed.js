const bcrypt = require('bcryptjs');
const { initDatabase, prisma } = require('../src/config/db');
const {
  generateSecureToken,
  getLocalLanIp,
  buildTableTargetUrl,
} = require('../src/controllers/qrCodeController');

// Easy-to-replace placeholder assets for SRE KHMER (replace with local uploads or CDN later)
const PLACEHOLDER_ASSETS = {
  logo: '/sre-khmer-logo.jpg',
  banner: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1600&q=80',
  sourSoups: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80',
  herbalSoups: 'https://images.unsplash.com/photo-1583835746434-cf1534674b41?auto=format&fit=crop&w=800&q=80',
  curry: 'https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=800&q=80',
  rice: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=800&q=80',
  noodles: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80',
  drinks: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80',
  coffee: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
  lokLak: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80',
  amok: 'https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=800&q=80',
  baiSachChrouk: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80',
  kuyTeav: 'https://images.unsplash.com/photo-1555126634-323283e090fa?auto=format&fit=crop&w=800&q=80',
};

async function seedDatabase(options = { disconnect: true }) {
  await initDatabase();

  console.log('Seeding / upgrading PostgreSQL database for SRE KHMER Restaurant...');

  // 1. Seed Roles & Permissions
  const roleDefinitions = [
    {
      name: 'SUPER_ADMIN',
      displayName: 'Super Administrator',
      description: 'Full system access including staff accounts, restaurant settings, and audit logs.',
      permissions: [
        { module: 'users', action: 'manage', code: 'users:manage' },
        { module: 'roles', action: 'manage', code: 'roles:manage' },
        { module: 'settings', action: 'manage', code: 'settings:manage' },
        { module: 'menu', action: 'manage', code: 'menu:manage' },
        { module: 'categories', action: 'manage', code: 'categories:manage' },
        { module: 'tables', action: 'manage', code: 'tables:manage' },
        { module: 'qrcodes', action: 'manage', code: 'qrcodes:manage' },
        { module: 'orders', action: 'manage', code: 'orders:manage' },
        { module: 'kitchen', action: 'manage', code: 'kitchen:manage' },
        { module: 'payments', action: 'manage', code: 'payments:manage' },
        { module: 'reports', action: 'view', code: 'reports:view' },
        { module: 'audit', action: 'view', code: 'audit:view' },
      ],
    },
    {
      name: 'ADMIN',
      displayName: 'Restaurant Admin',
      description: 'Manage products, categories, tables, QR codes, staff, orders, payments, and reports.',
      permissions: [
        { module: 'users', action: 'manage', code: 'users:manage' },
        { module: 'settings', action: 'manage', code: 'settings:manage' },
        { module: 'menu', action: 'manage', code: 'menu:manage' },
        { module: 'categories', action: 'manage', code: 'categories:manage' },
        { module: 'tables', action: 'manage', code: 'tables:manage' },
        { module: 'qrcodes', action: 'manage', code: 'qrcodes:manage' },
        { module: 'orders', action: 'manage', code: 'orders:manage' },
        { module: 'kitchen', action: 'manage', code: 'kitchen:manage' },
        { module: 'payments', action: 'manage', code: 'payments:manage' },
        { module: 'reports', action: 'view', code: 'reports:view' },
      ],
    },
    {
      name: 'CASHIER',
      displayName: 'Cashier',
      description: 'View orders, process payments, issue receipts, and complete customer orders.',
      permissions: [
        { module: 'orders', action: 'view', code: 'orders:view' },
        { module: 'orders', action: 'complete', code: 'orders:complete' },
        { module: 'payments', action: 'manage', code: 'payments:manage' },
        { module: 'tables', action: 'view', code: 'tables:view' },
        { module: 'reservations', action: 'manage', code: 'reservations:manage' },
      ],
    },
    {
      name: 'KITCHEN',
      displayName: 'Kitchen Staff',
      description: 'View incoming orders on Kitchen Dashboard and update preparation statuses only.',
      permissions: [
        { module: 'kitchen', action: 'manage', code: 'kitchen:manage' },
        { module: 'orders', action: 'prepare', code: 'orders:prepare' },
      ],
    },
    {
      name: 'CUSTOMER',
      displayName: 'Customer',
      description: 'Browse digital menu, add dishes to cart, place table orders, and track status.',
      permissions: [
        { module: 'menu', action: 'view', code: 'menu:view' },
        { module: 'orders', action: 'create', code: 'orders:create' },
      ],
    },
  ];

  const rolesMap = {};
  for (const r of roleDefinitions) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { displayName: r.displayName, description: r.description },
      create: {
        name: r.name,
        displayName: r.displayName,
        description: r.description,
      },
    });
    rolesMap[r.name] = role;

    for (const perm of r.permissions) {
      await prisma.permission.upsert({
        where: { roleId_code: { roleId: role.id, code: perm.code } },
        update: { module: perm.module, action: perm.action },
        create: {
          roleId: role.id,
          module: perm.module,
          action: perm.action,
          code: perm.code,
        },
      });
    }
  }

  // 2. Seed or Upgrade Restaurant Profile to SRE KHMER
  let restaurant = await prisma.restaurant.findFirst();
  if (!restaurant) {
    restaurant = await prisma.restaurant.create({
      data: {
        name: 'SRE KHMER',
        slug: 'sre-khmer',
        description:
          'Authentic Cambodian cuisine crafted with fresh farm herbs, aromatic lemongrass kroeung, and traditional family recipes.',
        logoUrl: PLACEHOLDER_ASSETS.logo,
        coverImageUrl: PLACEHOLDER_ASSETS.banner,
        address: 'Street 240, Sangkat Chaktomuk, Daun Penh, Phnom Penh, Cambodia',
        phone: '+855 23 888 999',
        email: 'hello@srekhmer.com',
        isActive: true,
      },
    });
  } else if (restaurant.slug === 'aurelia-bistro') {
    // Non-destructive branding upgrade of existing demo profile to SRE KHMER
    restaurant = await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: {
        name: 'SRE KHMER',
        slug: 'sre-khmer',
        description:
          'Authentic Cambodian cuisine crafted with fresh farm herbs, aromatic lemongrass kroeung, and traditional family recipes.',
        logoUrl: PLACEHOLDER_ASSETS.logo,
        coverImageUrl: PLACEHOLDER_ASSETS.banner,
        address: 'Street 240, Sangkat Chaktomuk, Daun Penh, Phnom Penh, Cambodia',
        phone: '+855 23 888 999',
        email: 'hello@srekhmer.com',
      },
    });
  }

  await prisma.restaurantSetting.upsert({
    where: { restaurantId: restaurant.id },
    update: {
      receiptFooter: 'សូមអរគុណ! Thank you for dining at SRE KHMER!',
    },
    create: {
      restaurantId: restaurant.id,
      currency: 'USD',
      currencySymbol: '$',
      taxPercentage: 0.0,
      serviceChargePercentage: 0.0,
      openingHours: 'Daily: 07:00 AM - 10:00 PM',
      language: 'en',
      menuVisible: true,
      orderingEnabled: true,
      allowTakeaway: true,
      allowDineIn: true,
      allowDelivery: true,
      defaultReservationDuration: 90,
      reservationBufferMinutes: 15,
      specialOfferTitle: 'Khmer Heritage Lunch & Dinner Set',
      specialOfferDescription:
        'Enjoy 10% complimentary jasmine tea pairing with any Family Hot Pot or Signature Fish Amok reservation.',
      paymentProvider: 'SANDBOX',
      receiptFooter: 'សូមអរគុណ! Thank you for dining at SRE KHMER!',
    },
  });

  // 3. Seed SRE KHMER Staff & Demo Users
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const demoUsers = [
    {
      email: 'admin@srekhmer.com',
      fullName: 'Sophea Sok (Restaurant Admin)',
      phone: '+855-12-888-001',
      roleId: rolesMap.ADMIN.id,
    },
    {
      email: 'kitchen@srekhmer.com',
      fullName: 'Chef Dara Meas (Head Chef)',
      phone: '+855-12-888-002',
      roleId: rolesMap.KITCHEN.id,
    },
    {
      email: 'superadmin@srekhmer.com',
      fullName: 'Vannak Chea (Owner / Super Admin)',
      phone: '+855-12-888-000',
      roleId: rolesMap.SUPER_ADMIN.id,
    },
    {
      email: 'cashier@srekhmer.com',
      fullName: 'Nita Keo (Cashier)',
      phone: '+855-12-888-003',
      roleId: rolesMap.CASHIER.id,
    },
    {
      email: 'customer@srekhmer.com',
      fullName: 'Guest Customer',
      phone: '+855-12-888-004',
      roleId: rolesMap.CUSTOMER.id,
    },
  ];

  const createdUsers = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, roleId: u.roleId, restaurantId: restaurant.id },
      create: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        phone: u.phone,
        roleId: u.roleId,
        restaurantId: restaurant.id,
        isActive: true,
      },
    });
    createdUsers[u.email] = user;
  }

  // 4. Seed Cambodian Menu Categories
  const categoryData = [
    {
      name: 'Sour Soups',
      nameKh: 'សម្លម្ជូរ',
      slug: 'sour-soups',
      description: 'Traditional tangy Khmer Samlor Machu soups simmered with tamarind, lotus stems, and fresh herbs.',
      imageUrl: PLACEHOLDER_ASSETS.sourSoups,
      sortOrder: 1,
    },
    {
      name: 'Herbal Soups',
      nameKh: 'សម្លប្រពៃណី',
      slug: 'herbal-soups',
      description: 'Rich, aromatic Cambodian herbal broths infused with toasted rice, kroeung paste, and seasonal greens.',
      imageUrl: PLACEHOLDER_ASSETS.herbalSoups,
      sortOrder: 2,
    },
    {
      name: 'Curry',
      nameKh: 'ការី និងអាម៉ុក',
      slug: 'curry',
      description: 'Velvety coconut curries and signature steamed Khmer Amok dishes.',
      imageUrl: PLACEHOLDER_ASSETS.curry,
      sortOrder: 3,
    },
    {
      name: 'Rice',
      nameKh: 'បាយពិសេស',
      slug: 'rice',
      description: 'Fragrant Kampot jasmine rice served with stir-fried beef, grilled pork, and wok specialties.',
      imageUrl: PLACEHOLDER_ASSETS.rice,
      sortOrder: 4,
    },
    {
      name: 'Noodles',
      nameKh: 'គុយទាវ និងនំបញ្ចុក',
      slug: 'noodles',
      description: 'Handcrafted Khmer rice noodles, Phnom Penh broth bowls, and wok-tossed favorites.',
      imageUrl: PLACEHOLDER_ASSETS.noodles,
      sortOrder: 5,
    },
    {
      name: 'Drinks',
      nameKh: 'ភេសជ្ជៈ',
      slug: 'drinks',
      description: 'Refreshing tropical fruit infusions, sugarcane lime, and authentic Cambodian iced coffee.',
      imageUrl: PLACEHOLDER_ASSETS.drinks,
      sortOrder: 6,
    },
  ];

  const categoriesMap = {};
  for (const c of categoryData) {
    const cat = await prisma.category.upsert({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug: c.slug } },
      update: {
        name: c.name,
        nameKh: c.nameKh,
        description: c.description,
        imageUrl: c.imageUrl,
        sortOrder: c.sortOrder,
        isActive: true,
      },
      create: {
        restaurantId: restaurant.id,
        name: c.name,
        nameKh: c.nameKh,
        slug: c.slug,
        description: c.description,
        imageUrl: c.imageUrl,
        sortOrder: c.sortOrder,
        isActive: true,
      },
    });
    categoriesMap[c.slug] = cat;
  }

  // 5. Seed Cambodian Menu Products (USD)
  const menuItemsData = [
    {
      categorySlug: 'sour-soups',
      name: 'Samlor Machu Kreung (Beef Sour Soup)',
      nameKh: 'សម្លម្ជូរគ្រឿងសាច់គោ',
      slug: 'samlor-machu-kreung',
      description:
        'Tender beef ribs slow-simmered with lemongrass kroeung, fresh tamarind, water spinach, and aromatic sawtooth coriander.',
      price: 7.5,
      imageUrl: PLACEHOLDER_ASSETS.sourSoups,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 15,
      calories: 420,
      variants: [
        { name: 'Individual Bowl', priceAdjustment: 0.0 },
        { name: 'Family Hot Pot', priceAdjustment: 5.5 },
      ],
      extras: [
        { name: 'Steamed Jasmine Rice', price: 1.0 },
        { name: 'Extra Fresh Herbs & Chili', price: 0.5 },
      ],
    },
    {
      categorySlug: 'sour-soups',
      name: 'Samlor Machu Yuon (Mekong Fish Sour Soup)',
      nameKh: 'សម្លម្ជូរត្រីទន្លេមេគង្គ',
      slug: 'samlor-machu-yuon',
      description:
        'Sweet and sour Mekong river fish broth with fresh pineapple, tomatoes, lotus stems, and sweet basil.',
      price: 8.0,
      imageUrl: PLACEHOLDER_ASSETS.sourSoups,
      isAvailable: true,
      isPopular: false,
      prepTimeMinutes: 14,
      calories: 380,
      variants: [
        { name: 'Individual Bowl', priceAdjustment: 0.0 },
        { name: 'Family Hot Pot', priceAdjustment: 6.0 },
      ],
      extras: [{ name: 'Steamed Jasmine Rice', price: 1.0 }],
    },
    {
      categorySlug: 'herbal-soups',
      name: 'Samlor Korko (Traditional Khmer Herbal Soup)',
      nameKh: 'សម្លកកូរខ្មែរ',
      slug: 'samlor-korko',
      description:
        'Cambodia’s beloved heritage soup made with roasted ground rice, green papaya, pumpkin, long beans, moringa leaves, and catfish.',
      price: 7.5,
      imageUrl: PLACEHOLDER_ASSETS.herbalSoups,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 16,
      calories: 450,
      variants: [
        { name: 'With Mekong Catfish', priceAdjustment: 0.0 },
        { name: 'With Pork Belly', priceAdjustment: 0.5 },
      ],
      extras: [{ name: 'Steamed Jasmine Rice', price: 1.0 }],
    },
    {
      categorySlug: 'herbal-soups',
      name: 'Samlor Proher (Aromatic Herb & Bamboo Soup)',
      nameKh: 'សម្លប្រហើរទំពាំង',
      slug: 'samlor-proher',
      description:
        'Light and fragrant herbal broth featuring fresh bamboo shoots, sponge gourd, wild mushrooms, and sweet basil.',
      price: 6.5,
      imageUrl: PLACEHOLDER_ASSETS.herbalSoups,
      isAvailable: true,
      isPopular: false,
      prepTimeMinutes: 12,
      calories: 310,
      variants: [{ name: 'Regular Bowl', priceAdjustment: 0.0 }],
      extras: [{ name: 'Steamed Jasmine Rice', price: 1.0 }],
    },
    {
      categorySlug: 'curry',
      name: 'Amok Trey (Steamed Fish Amok)',
      nameKh: 'អាម៉ុកត្រី',
      slug: 'amok-trey',
      description:
        'Fresh river fish fillet folded in velvety coconut cream, yellow kroeung, and noni leaves, steamed in a banana leaf cup.',
      price: 8.5,
      imageUrl: PLACEHOLDER_ASSETS.amok,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 18,
      calories: 520,
      variants: [
        { name: 'River Fish Fillet', priceAdjustment: 0.0 },
        { name: 'Tiger Prawns', priceAdjustment: 2.0 },
      ],
      extras: [
        { name: 'Extra Coconut Cream Drizzle', price: 0.75 },
        { name: 'Steamed Jasmine Rice', price: 1.0 },
      ],
    },
    {
      categorySlug: 'curry',
      name: 'Kari Sach Moan (Khmer Red Chicken Curry)',
      nameKh: 'ការីសាច់មាន់ខ្មែរ',
      slug: 'kari-sach-moan',
      description:
        'Slow-braised free-range chicken in mildly spiced coconut red curry with sweet potatoes, green beans, and crispy baguette.',
      price: 7.5,
      imageUrl: PLACEHOLDER_ASSETS.curry,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 15,
      calories: 590,
      variants: [
        { name: 'With Warm French Baguette', priceAdjustment: 0.0 },
        { name: 'With Rice Vermicelli', priceAdjustment: 0.0 },
      ],
      extras: [{ name: 'Extra Baguette', price: 1.0 }],
    },
    {
      categorySlug: 'rice',
      name: 'Lok Lak Beef with Jasmine Rice',
      nameKh: 'បាយឡុកឡាក់សាច់គោ',
      slug: 'lok-lak-beef',
      description:
        'Wok-seared marinated beef cubes served over crisp lettuce, tomatoes, steamed rice, a fried egg, and Kampot pepper-lime dip.',
      price: 8.0,
      imageUrl: PLACEHOLDER_ASSETS.lokLak,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 12,
      calories: 640,
      variants: [
        { name: 'Standard Portion', priceAdjustment: 0.0 },
        { name: 'Extra Beef Portion', priceAdjustment: 2.5 },
      ],
      extras: [
        { name: 'Extra Fried Egg', price: 1.0 },
        { name: 'Extra Kampot Pepper Lime Sauce', price: 0.5 },
      ],
    },
    {
      categorySlug: 'rice',
      name: 'Bai Sach Chrouk (Char-Grilled Pork & Rice)',
      nameKh: 'បាយសាច់ជ្រូកអាំង',
      slug: 'bai-sach-chrouk',
      description:
        'Thinly sliced pork marinated in palm sugar and garlic, grilled over charcoal, served with broken rice, pickled vegetables, and clear soup.',
      price: 5.5,
      imageUrl: PLACEHOLDER_ASSETS.baiSachChrouk,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 10,
      calories: 560,
      variants: [
        { name: 'Regular Plate', priceAdjustment: 0.0 },
        { name: 'Large Plate + Omelette', priceAdjustment: 1.5 },
      ],
      extras: [{ name: 'Salted Duck Egg', price: 1.0 }],
    },
    {
      categorySlug: 'noodles',
      name: 'Kuy Teav Phnom Penh',
      nameKh: 'គុយទាវភ្នំពេញ',
      slug: 'kuy-teav-phnom-penh',
      description:
        'Signature clear pork-bone broth with rice noodles, minced pork, prawns, crispy garlic shallots, bean sprouts, and fresh lime.',
      price: 6.0,
      imageUrl: PLACEHOLDER_ASSETS.kuyTeav,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 10,
      calories: 490,
      variants: [
        { name: 'Soup Style', priceAdjustment: 0.0 },
        { name: 'Dry Style (Broth on Side)', priceAdjustment: 0.0 },
      ],
      extras: [
        { name: 'Extra Prawns (3 pcs)', price: 2.0 },
        { name: 'Crispy Dough Stick (Chakvay)', price: 0.75 },
      ],
    },
    {
      categorySlug: 'noodles',
      name: 'Nom Banh Chok (Khmer Green Curry Noodles)',
      nameKh: 'នំបញ្ចុកសម្លខ្មែរ',
      slug: 'nom-banh-chok',
      description:
        'Fresh fermented rice noodles topped with fragrant lemongrass fish green gravy, banana blossom, cucumber, and crispy lotus shoots.',
      price: 5.0,
      imageUrl: PLACEHOLDER_ASSETS.noodles,
      isAvailable: true,
      isPopular: false,
      prepTimeMinutes: 8,
      calories: 390,
      variants: [
        { name: 'Traditional Green Fish Gravy', priceAdjustment: 0.0 },
        { name: 'Red Chicken Curry Gravy', priceAdjustment: 1.0 },
      ],
      extras: [{ name: 'Extra Fresh Herbs Basket', price: 0.5 }],
    },
    {
      categorySlug: 'drinks',
      name: 'Kafae Teuk Doh Ko (Iced Khmer Milk Coffee)',
      nameKh: 'កាហ្វេទឹកដោះគោទឹកកក',
      slug: 'iced-khmer-milk-coffee',
      description:
        'Dark-roasted Cambodian Robusta coffee slowly dripped over sweet condensed milk and crushed ice.',
      price: 2.75,
      imageUrl: PLACEHOLDER_ASSETS.coffee,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 4,
      calories: 180,
      variants: [
        { name: 'Regular Sweetness', priceAdjustment: 0.0 },
        { name: 'Less Sweet (50%)', priceAdjustment: 0.0 },
      ],
      extras: [{ name: 'Extra Espresso Shot', price: 0.75 }],
    },
    {
      categorySlug: 'drinks',
      name: 'Fresh Sugarcane & Kumquat Juice',
      nameKh: 'ទឹកអំពៅក្រូចឆ្មារស្រស់',
      slug: 'fresh-sugarcane-kumquat',
      description: 'Cold-pressed Cambodian sugarcane juice balanced with tangy fresh kumquat and ice.',
      price: 2.5,
      imageUrl: PLACEHOLDER_ASSETS.drinks,
      isAvailable: true,
      isPopular: true,
      prepTimeMinutes: 3,
      calories: 130,
      variants: [
        { name: 'Regular Glass', priceAdjustment: 0.0 },
        { name: 'Pitcher (1L)', priceAdjustment: 4.5 },
      ],
      extras: [],
    },
  ];

  const createdMenuItems = [];
  for (const item of menuItemsData) {
    const category = categoriesMap[item.categorySlug];
    const existingItem = await prisma.menuItem.findUnique({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug: item.slug } },
    });

    if (!existingItem) {
      const created = await prisma.menuItem.create({
        data: {
          restaurantId: restaurant.id,
          categoryId: category.id,
          name: item.name,
          nameKh: item.nameKh || null,
          slug: item.slug,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl,
          isAvailable: item.isAvailable,
          isPopular: item.isPopular,
          prepTimeMinutes: item.prepTimeMinutes,
          calories: item.calories || null,
          images: {
            create: [
              {
                imageUrl: item.imageUrl,
                altText: item.name,
                isPrimary: true,
                sortOrder: 1,
              },
            ],
          },
          variants: { create: item.variants },
          extras: { create: item.extras },
        },
        include: { variants: true, extras: true },
      });
      createdMenuItems.push(created);
    } else {
      const repairData = {};
      if (!existingItem.nameKh && item.nameKh) repairData.nameKh = item.nameKh;
      if (existingItem.imageUrl && existingItem.imageUrl.includes('1565557623262')) {
        repairData.imageUrl = item.imageUrl;
      }
      if (Object.keys(repairData).length > 0) {
        await prisma.menuItem.update({
          where: { id: existingItem.id },
          data: repairData,
        });
      }
      const fullItem = await prisma.menuItem.findUnique({
        where: { id: existingItem.id },
        include: { variants: true, extras: true },
      });
      createdMenuItems.push(fullItem);
    }
  }

  // 6. Seed Tables with Cryptographic Table Tokens & Secure QR Codes
  const lanIp = getLocalLanIp();
  const frontendUrl = process.env.FRONTEND_URL || `http://${lanIp}:5173`;
  const tablesData = [
    { tableNumber: 'T01', name: 'Table 01 - Lotus Window', capacity: 2, floorZone: 'Main Hall', tableShape: 'ROUND', posX: 1, posY: 1, status: 'AVAILABLE' },
    { tableNumber: 'T02', name: 'Table 02 - Center Dining', capacity: 4, floorZone: 'Main Hall', tableShape: 'SQUARE', posX: 2, posY: 1, status: 'AVAILABLE' },
    { tableNumber: 'T03', name: 'Table 03 - Family Booth', capacity: 6, floorZone: 'Main Hall', tableShape: 'RECTANGLE', posX: 3, posY: 1, status: 'AVAILABLE' },
    { tableNumber: 'T04', name: 'Table 04 - Courtyard', capacity: 4, floorZone: 'Garden Patio', tableShape: 'ROUND', posX: 1, posY: 2, status: 'AVAILABLE' },
    { tableNumber: 'T05', name: 'Table 05 - Frangipani Patio', capacity: 4, floorZone: 'Garden Patio', tableShape: 'ROUND', posX: 2, posY: 2, status: 'AVAILABLE' },
    { tableNumber: 'T06', name: 'Table 06 - VIP Angkor Room', capacity: 8, floorZone: 'Private VIP', tableShape: 'VIP_BOOTH', posX: 3, posY: 2, status: 'AVAILABLE' },
    { tableNumber: 'T07', name: 'Table 07 - Romdoul Corner', capacity: 2, floorZone: 'Main Hall', tableShape: 'ROUND', posX: 4, posY: 1, status: 'AVAILABLE' },
    { tableNumber: 'T08', name: 'Table 08 - Terrace Pavilion', capacity: 6, floorZone: 'Garden Patio', tableShape: 'RECTANGLE', posX: 4, posY: 2, status: 'AVAILABLE' },
  ];

  // Backfill secure tableTokens on any existing tables that lack one
  const allExistingTables = await prisma.restaurantTable.findMany({
    include: { qrCodes: true },
  });
  for (const existingTbl of allExistingTables) {
    if (!existingTbl.tableToken) {
      const token = generateSecureToken('TBL');
      await prisma.restaurantTable.update({
        where: { id: existingTbl.id },
        data: { tableToken: token },
      });
      for (const qr of existingTbl.qrCodes) {
        await prisma.qrCode.update({
          where: { id: qr.id },
          data: { targetUrl: buildTableTargetUrl(frontendUrl, token, qr.code) },
        });
      }
    }
  }

  const createdTables = [];
  for (const t of tablesData) {
    let table = await prisma.restaurantTable.findUnique({
      where: {
        restaurantId_tableNumber: {
          restaurantId: restaurant.id,
          tableNumber: t.tableNumber,
        },
      },
      include: { qrCodes: true },
    });

    if (!table) {
      const tableToken = generateSecureToken('TBL');
      table = await prisma.restaurantTable.create({
        data: {
          restaurantId: restaurant.id,
          tableNumber: t.tableNumber,
          name: t.name,
          tableToken,
          capacity: t.capacity,
          floorZone: t.floorZone,
          tableShape: t.tableShape || 'RECTANGLE',
          posX: t.posX || 0,
          posY: t.posY || 0,
          status: t.status,
          isActive: true,
        },
        include: { qrCodes: true },
      });
    }

    createdTables.push(table);

    if (!table.qrCodes || table.qrCodes.length === 0) {
      const qrCodeToken = generateSecureToken(`QR-${t.tableNumber}`);
      await prisma.qrCode.create({
        data: {
          restaurantId: restaurant.id,
          tableId: table.id,
          code: qrCodeToken,
          label: `${t.tableNumber} - ${table.name}`,
          type: 'TABLE',
          targetUrl: buildTableTargetUrl(frontendUrl, table.tableToken, qrCodeToken),
          isActive: true,
          scanCount: 0,
        },
      });
    }
  }

  // 7. Seed Sample Orders if none exist yet
  const existingOrdersCount = await prisma.order.count();
  if (existingOrdersCount === 0 && createdMenuItems.length >= 4 && createdTables.length >= 2) {
    const itemAmok = createdMenuItems.find((i) => i.slug === 'amok-trey') || createdMenuItems[0];
    const itemLokLak = createdMenuItems.find((i) => i.slug === 'lok-lak-beef') || createdMenuItems[1];
    const itemCoffee = createdMenuItems.find((i) => i.slug === 'iced-khmer-milk-coffee') || createdMenuItems[2];

    const ord1Total = Number((Number(itemAmok.price) + Number(itemCoffee.price) * 2).toFixed(2));
    const order1 = await prisma.order.create({
      data: {
        restaurantId: restaurant.id,
        orderNumber: 'ORD-20261128-1001',
        trackingToken: 'SK-DEMO-1001',
        isDemo: true,
        tableId: createdTables[0].id,
        orderType: 'DINE_IN',
        customerName: 'Dara Sokha',
        status: 'COMPLETED',
        subtotal: ord1Total,
        taxAmount: 0,
        serviceChargeAmount: 0,
        totalAmount: ord1Total,
        exchangeRateKhr: 4100,
        totalAmountKhr: Math.round((ord1Total * 4100) / 100) * 100,
        paymentStatus: 'PAID',
        acceptedAt: new Date(Date.now() - 3600000),
        preparingAt: new Date(Date.now() - 3200000),
        readyAt: new Date(Date.now() - 2600000),
        completedAt: new Date(Date.now() - 2000000),
        items: {
          create: [
            {
              menuItemId: itemAmok.id,
              itemName: itemAmok.name,
              unitPrice: itemAmok.price,
              quantity: 1,
              totalPrice: itemAmok.price,
              status: 'READY',
            },
            {
              menuItemId: itemCoffee.id,
              itemName: itemCoffee.name,
              unitPrice: itemCoffee.price,
              quantity: 2,
              totalPrice: Number((Number(itemCoffee.price) * 2).toFixed(2)),
              status: 'READY',
            },
          ],
        },
        statusHistory: {
          create: [
            { fromStatus: null, toStatus: 'NEW', note: 'Order placed via QR scan' },
            { fromStatus: 'NEW', toStatus: 'ACCEPTED', note: 'Accepted by kitchen' },
            { fromStatus: 'ACCEPTED', toStatus: 'PREPARING', note: 'Cooking started' },
            { fromStatus: 'PREPARING', toStatus: 'READY', note: 'Ready to serve' },
            { fromStatus: 'READY', toStatus: 'COMPLETED', note: 'Order completed' },
          ],
        },
      },
    });

    await prisma.payment.create({
      data: {
        orderId: order1.id,
        paymentMethod: 'CASH',
        amount: ord1Total,
        status: 'PAID',
        refundStatus: 'NONE',
        transactionRef: 'TXN-SK-1001',
        provider: 'INTERNAL',
        paidAt: new Date(Date.now() - 2000000),
        processedById: createdUsers['admin@srekhmer.com'].id,
      },
    });

    const ord2Total = Number((Number(itemLokLak.price) * 2).toFixed(2));
    await prisma.order.create({
      data: {
        restaurantId: restaurant.id,
        orderNumber: 'ORD-20261128-1002',
        trackingToken: 'SK-DEMO-1002',
        isDemo: true,
        tableId: createdTables[1].id,
        orderType: 'DINE_IN',
        customerName: 'Sreyneath Chan',
        specialInstructions: 'Less spicy, extra lime pepper sauce',
        status: 'NEW',
        subtotal: ord2Total,
        taxAmount: 0,
        serviceChargeAmount: 0,
        totalAmount: ord2Total,
        exchangeRateKhr: 4100,
        totalAmountKhr: Math.round((ord2Total * 4100) / 100) * 100,
        paymentStatus: 'UNPAID',
        items: {
          create: [
            {
              menuItemId: itemLokLak.id,
              itemName: itemLokLak.name,
              unitPrice: itemLokLak.price,
              quantity: 2,
              totalPrice: ord2Total,
              specialInstructions: 'Medium well beef',
              status: 'PENDING',
            },
          ],
        },
        statusHistory: {
          create: [{ fromStatus: null, toStatus: 'NEW', note: 'New order from Table T02' }],
        },
      },
    });

    await prisma.restaurantTable.update({
      where: { id: createdTables[1].id },
      data: { status: 'OCCUPIED' },
    });
  }

  // Seed realistic Cambodian ingredient inventory when empty & flag allows
  if (process.env.SEED_DEMO_INGREDIENTS !== 'false') {
    const existingIngredients = await prisma.ingredientStock.count({
      where: { restaurantId: restaurant.id },
    });
    if (existingIngredients === 0) {
      const seedIngredients = [
        { name: 'Freshwater River Fish Fillet', nameKh: 'សាច់ត្រីទន្លេសាប', category: 'Proteins', unit: 'kg', quantity: 14.5, lowStockThreshold: 5 },
        { name: 'Tenderloin Beef', nameKh: 'សាច់គោផុយ', category: 'Proteins', unit: 'kg', quantity: 4.0, lowStockThreshold: 5 }, // Low
        { name: 'Pork Belly & Shoulder', nameKh: 'សាច់ជ្រូក', category: 'Proteins', unit: 'kg', quantity: 9.0, lowStockThreshold: 4 },
        { name: 'Farm Duck Eggs', nameKh: 'ពងទា', category: 'Proteins', unit: 'pcs', quantity: 80, lowStockThreshold: 24 },
        { name: 'Fresh Coconut Cream', nameKh: 'ខ្ទិះដូងស្រស់', category: 'Dairy & Liquids', unit: 'L', quantity: 3.0, lowStockThreshold: 4 }, // Low
        { name: 'Yellow Kroeung Paste', nameKh: 'គ្រឿងបុកពណ៌លឿង', category: 'Spices & Pastes', unit: 'kg', quantity: 6.5, lowStockThreshold: 2.5 },
        { name: 'Noni Leaves (Slek Nhor)', nameKh: 'ស្លឹកញ', category: 'Herbs & Greens', unit: 'bunches', quantity: 0, lowStockThreshold: 6 }, // Out
        { name: 'Kampot Black & Red Pepper', nameKh: 'ម្រេចកំពត', category: 'Spices & Pastes', unit: 'kg', quantity: 2.8, lowStockThreshold: 1 },
        { name: 'Organic Palm Sugar', nameKh: 'ស្ករត្នោត', category: 'Pantry', unit: 'kg', quantity: 12.0, lowStockThreshold: 3 },
        { name: 'Phka Rumduol Jasmine Rice', nameKh: 'អង្ករផ្ការំដួល', category: 'Grains', unit: 'kg', quantity: 48.0, lowStockThreshold: 15 },
        { name: 'Fresh Sugarcane Juice', nameKh: 'ទឹកអំពៅស្រស់', category: 'Beverages', unit: 'L', quantity: 2.0, lowStockThreshold: 4 }, // Low
        { name: 'Fresh Kumquat & Lime', nameKh: 'ក្រូចឆ្មារ និងក្រូចឃ្វិច', category: 'Produce', unit: 'kg', quantity: 5.5, lowStockThreshold: 2 },
      ];
      await prisma.ingredientStock.createMany({
        data: seedIngredients.map((item) => ({
          restaurantId: restaurant.id,
          ...item,
        })),
      });
    }
  }

  console.log('SRE KHMER seed & upgrade completed successfully!');
  if (options.disconnect) {
    await prisma.$disconnect();
  }
  return restaurant;
}

if (require.main === module) {
  seedDatabase({ disconnect: true }).catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
