import { useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Layout, Menu, Button, Typography, theme, Drawer, Grid } from 'antd';
import {
  DashboardOutlined,
  ShoppingCartOutlined,
  FileTextOutlined,
  TeamOutlined,
  AppstoreOutlined,
  ShoppingOutlined,
  TruckOutlined,
  BarChartOutlined,
  SettingOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MenuOutlined,
  RobotOutlined,
} from '@ant-design/icons';
import useAuthStore from '../store/authStore';
import { logoutApi } from '../api/auth.api';
import PWAInstallButton from './PWAInstallButton';

const { Header, Sider, Content, Footer } = Layout;
const { Text } = Typography;
const { useBreakpoint } = Grid;

const menuItems = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/assistant', icon: <RobotOutlined />, label: 'AI Assistant' },
  { key: '/billing', icon: <ShoppingCartOutlined />, label: 'Billing' },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Invoices' },
  { key: '/customers', icon: <TeamOutlined />, label: 'Customers' },
  { key: '/products', icon: <AppstoreOutlined />, label: 'Products' },
  { key: '/purchases', icon: <ShoppingOutlined />, label: 'Purchases' },
  { key: '/suppliers', icon: <TruckOutlined />, label: 'Suppliers' },
  { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
  { key: '/settings', icon: <SettingOutlined />, label: 'Settings' },
];

const bottomNavItems = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Home' },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Invoices' },
  { key: '/assistant', icon: <RobotOutlined />, label: 'AI', highlight: true },
  { key: '/customers', icon: <TeamOutlined />, label: 'Customers' },
  { key: 'more', icon: <MenuOutlined />, label: 'More' },
];

const moreDrawerItems = [
  { key: '/billing', icon: <ShoppingCartOutlined />, label: 'Billing' },
  { key: '/products', icon: <AppstoreOutlined />, label: 'Products' },
  { key: '/purchases', icon: <ShoppingOutlined />, label: 'Purchases' },
  { key: '/suppliers', icon: <TruckOutlined />, label: 'Suppliers' },
  { key: '/reports', icon: <BarChartOutlined />, label: 'Reports' },
  { key: '/settings', icon: <SettingOutlined />, label: 'Settings' },
];

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const screens = useBreakpoint();
  const {
    token: { colorBgContainer, borderRadiusLG },
  } = theme.useToken();

  const isMobile = screens.md === false;

  const selectedKey =
    menuItems.find((item) => location.pathname.startsWith(item.key))?.key ||
    '/dashboard';

  const handleDesktopMenuClick = ({ key }) => navigate(key);

  const handleBottomNavClick = (key) => {
    if (key === 'more') {
      setMoreDrawerOpen(true);
    } else {
      navigate(key);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // Logout from client even if server call fails
    }
    logout();
    navigate('/login', { replace: true });
  };

  // ── Mobile layout ──────────────────────────────────────────────────────────
  if (isMobile) {
    return (
      <Layout style={{ minHeight: '100vh', paddingBottom: 56 }}>
        <Header
          style={{
            padding: '0 16px',
            background: '#001529',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 9,
            height: 52,
            lineHeight: '52px',
          }}
        >
          <Text strong style={{ color: '#fff', fontSize: 16 }}>
            Business ERP
          </Text>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <PWAInstallButton />
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={handleLogout}
              style={{ color: '#ff7875' }}
              size="small"
            />
          </div>
        </Header>

        <Content
          style={{
            margin: 8,
            padding: 12,
            background: colorBgContainer,
            borderRadius: borderRadiusLG,
          }}
        >
          <Outlet />
        </Content>

        {/* Bottom tab bar */}
        <div
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: 56,
            background: colorBgContainer,
            borderTop: '1px solid #f0f0f0',
            display: 'flex',
            zIndex: 100,
          }}
        >
          {bottomNavItems.map((item) => {
            const isActive =
              item.key !== 'more' && location.pathname.startsWith(item.key);

            if (item.highlight) {
              // AI tab — circular gradient center button (Apple/Stripe style)
              return (
                <div
                  key={item.key}
                  onClick={() => handleBottomNavClick(item.key)}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    fontSize: 10,
                    padding: '4px 0',
                    userSelect: 'none',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                >
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background:
                        'linear-gradient(135deg, #1677ff 0%, #722ed1 100%)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 20,
                      marginTop: -16,
                      boxShadow: '0 4px 12px rgba(22,119,255,0.35)',
                      border: '3px solid #fff',
                    }}
                  >
                    {item.icon}
                  </span>
                  <span
                    style={{
                      marginTop: 2,
                      color: isActive ? '#1677ff' : '#595959',
                      fontWeight: isActive ? 600 : 400,
                    }}
                  >
                    {item.label}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={item.key}
                onClick={() => handleBottomNavClick(item.key)}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: isActive ? '#1677ff' : '#8c8c8c',
                  fontSize: 10,
                  padding: '4px 0',
                  userSelect: 'none',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <span style={{ fontSize: 20, lineHeight: '24px' }}>
                  {item.icon}
                </span>
                <span style={{ marginTop: 2 }}>{item.label}</span>
              </div>
            );
          })}
        </div>

        {/* "More" drawer */}
        <Drawer
          title={<Text strong>Menu — {user?.name || 'Admin'}</Text>}
          placement="bottom"
          height="auto"
          open={moreDrawerOpen}
          onClose={() => setMoreDrawerOpen(false)}
          styles={{ body: { padding: 0 } }}
        >
          {moreDrawerItems.map((item) => (
            <div
              key={item.key}
              onClick={() => {
                navigate(item.key);
                setMoreDrawerOpen(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '14px 24px',
                cursor: 'pointer',
                color: location.pathname.startsWith(item.key)
                  ? '#1677ff'
                  : '#262626',
                fontSize: 15,
                gap: 12,
                borderBottom: '1px solid #f5f5f5',
              }}
            >
              <span style={{ fontSize: 18 }}>{item.icon}</span>
              <span>{item.label}</span>
            </div>
          ))}
          <div
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '14px 24px',
              cursor: 'pointer',
              color: '#ff4d4f',
              fontSize: 15,
              gap: 12,
            }}
          >
            <span style={{ fontSize: 18 }}>
              <LogoutOutlined />
            </span>
            <span>Logout</span>
          </div>
        </Drawer>
      </Layout>
    );
  }

  // ── Desktop layout (unchanged) ─────────────────────────────────────────────
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        breakpoint="lg"
        style={{
          overflow: 'auto',
          height: '100vh',
          position: 'fixed',
          left: 0,
          top: 0,
          bottom: 0,
          zIndex: 10,
        }}
      >
        <div
          style={{
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '12px 0',
          }}
        >
          <Text
            strong
            style={{
              color: '#fff',
              fontSize: collapsed ? 14 : 18,
              whiteSpace: 'nowrap',
              transition: 'font-size 0.2s',
            }}
          >
            {collapsed ? 'BE' : 'Business ERP'}
          </Text>
        </div>

        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={handleDesktopMenuClick}
        />
      </Sider>

      <Layout
        style={{
          marginLeft: collapsed ? 80 : 200,
          transition: 'margin-left 0.2s',
        }}
      >
        <Header
          style={{
            padding: '0 24px',
            background: colorBgContainer,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #f0f0f0',
            position: 'sticky',
            top: 0,
            zIndex: 9,
          }}
        >
          <Button
            type="text"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ fontSize: 16, width: 48, height: 48 }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <PWAInstallButton />
            <Text style={{ color: '#595959' }}>{user?.name || 'Admin'}</Text>
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={handleLogout}
              danger
            >
              Logout
            </Button>
          </div>
        </Header>

        <Content
          style={{
            margin: 16,
            padding: 24,
            background: colorBgContainer,
            borderRadius: borderRadiusLG,
            minHeight: 'calc(100vh - 64px - 70px - 32px)',
          }}
        >
          <Outlet />
        </Content>

        <Footer style={{ textAlign: 'center', padding: '12px 24px' }}>
          <Text type="secondary">Business ERP v1.0</Text>
        </Footer>
      </Layout>
    </Layout>
  );
}
