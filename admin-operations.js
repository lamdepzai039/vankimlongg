(() => {
  const initializeAdmin = () => {
    const $ = id => document.getElementById(id);
    const loginLink = $('loginLink');
    const userMenu = $('userMenu');
    const userAvatar = $('userAvatar');
    const navUserName = $('navUserName');
    const navUserEmail = $('navUserEmail');
    const userMenuStatus = $('userMenuStatus');
    const openAdmin = $('openAdminQuotes');
    const signOutButton = $('signOutButton');
    const dialog = $('adminQuotesDialog');
    const closeButton = $('closeAdminQuotes');
    const statusLine = $('adminQuotesStatus');
    const refreshButton = $('refreshAdminQuotes');
    const crmBoard = $('adminCrmBoard');
    const crmSearch = $('adminQuoteSearch');
    const crmPeriod = $('adminQuotePeriod');
    const dispatchSearch = $('adminDispatchSearch');
    const dispatchFilter = $('adminDispatchFilter');
    const dispatchList = $('adminDispatchList');
    const vehicleDirectory = $('adminVehicleDirectory');
    const driverDirectory = $('adminDriverDirectory');
    const vehicleForm = $('adminVehicleForm');
    const driverForm = $('adminDriverForm');
    const exportButton = $('exportAdminQuotes');
    const tabs = [...document.querySelectorAll('[data-admin-tab]')];
    const panels = [...document.querySelectorAll('[data-admin-panel]')];
    const supabaseUrl = 'https://kxmmjpihaasqfxvyeoxz.supabase.co';
    const supabaseKey = 'sb_publishable_1BFcHm4cSDYuKuI129P8Sg_Hm_5_rEh';
    const statuses = ['new', 'contacting', 'quoted', 'won', 'lost'];
    const statusLabels = {
      new: 'Mới',
      contacting: 'Đang liên hệ',
      quoted: 'Đã báo giá',
      won: 'Đã chốt',
      lost: 'Không tiếp tục'
    };
    const dispatchLabels = {
      unplanned: 'Chưa điều phối',
      assigned: 'Đã phân xe',
      loading: 'Đang nhận hàng',
      in_transit: 'Đang vận chuyển',
      delivered: 'Đã giao',
      cancelled: 'Đã hủy'
    };
    const historyLabels = {
      created: 'Khởi tạo hồ sơ xử lý',
      status: 'Đổi trạng thái',
      priority: 'Đổi mức ưu tiên',
      assignee: 'Đổi người phụ trách',
      follow_up: 'Đổi lịch nhắc',
      internal_note: 'Cập nhật ghi chú nội bộ',
      dispatch_status: 'Đổi trạng thái chuyến',
      vehicle: 'Đổi xe được phân',
      driver: 'Đổi tài xế',
      pickup: 'Đổi lịch nhận hàng',
      delivery: 'Đổi lịch giao hàng'
    };
    let client;
    let adminUser;
    let isAdmin = false;
    let isLoading = false;
    let quotes = [];
    let vehicles = [];
    let drivers = [];
    let activities = [];
    let analytics = {};
    let dailyAnalytics = [];
    let routeAnalytics = [];
    let visibleQuotes = [];

    const getClient = () => {
      if (window.vklSupabaseClient) return window.vklSupabaseClient;
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('Không tải được thư viện Supabase.');
      }
      const storage = localStorage.getItem('vkl_auth_remember') === 'true' ? localStorage : sessionStorage;
      window.vklSupabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey, {
        auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      return window.vklSupabaseClient;
    };

    const setStatus = (text, kind) => {
      statusLine.textContent = text;
      if (kind) statusLine.dataset.kind = kind;
      else delete statusLine.dataset.kind;
    };

    const errorText = error => {
      if (error && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code)) {
        return 'Thiếu cấu hình trung tâm admin. Chạy supabase/admin-operations-setup.sql trong Supabase SQL Editor rồi tải lại.';
      }
      if (error && error.code === '42501') {
        return 'Supabase từ chối thao tác. Kiểm tra role admin và chính sách RLS.';
      }
      return 'Không thể hoàn tất thao tác. Vui lòng thử lại.';
    };

    const showSession = session => {
      const user = session && session.user;
      adminUser = user || null;
      isAdmin = !!(user && user.app_metadata && user.app_metadata.role === 'admin');
      if (!user) {
        userMenu.hidden = true;
        loginLink.hidden = false;
        if (dialog.open) dialog.close();
        return;
      }
      const name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.username)) ||
        (user.email ? user.email.split('@')[0] : '') || 'Tài khoản';
      const initials = name.trim().split(/\s+/).slice(-2).map(part => part.charAt(0)).join('').toLocaleUpperCase('vi-VN') || 'V';
      loginLink.hidden = true;
      userMenu.hidden = false;
      navUserName.textContent = name;
      navUserName.title = name;
      userAvatar.textContent = initials;
      userMenu.querySelector('summary').setAttribute('aria-label', 'Tài khoản ' + name);
      navUserEmail.textContent = user.email || '';
      openAdmin.hidden = !isAdmin;
      userMenuStatus.textContent = '';
      if (!isAdmin && dialog.open) dialog.close();
    };

    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const labelControl = (title, control, wide) => {
      const label = el('label', 'admin-control-label' + (wide ? ' wide' : ''), title);
      label.appendChild(control);
      return label;
    };

    const makeSelect = (title, field, options, value) => {
      const select = el('select', 'admin-control-select');
      select.dataset.field = field;
      select.setAttribute('aria-label', title);
      options.forEach(([optionValue, optionLabel]) => {
        const option = el('option', '', optionLabel);
        option.value = optionValue;
        select.appendChild(option);
      });
      select.value = value || '';
      return labelControl(title, select);
    };

    const textControl = (title, field, value, options) => {
      const input = el(options && options.multiline ? 'textarea' : 'input',
        options && options.multiline ? 'admin-control-textarea' : 'admin-control-input');
      input.dataset.field = field;
      input.setAttribute('aria-label', title);
      if (options && options.type) input.type = options.type;
      if (options && options.placeholder) input.placeholder = options.placeholder;
      if (options && options.min !== undefined) input.min = String(options.min);
      if (options && options.step) input.step = options.step;
      input.value = value || '';
      return labelControl(title, input, options && options.wide);
    };

    const dateTimeValue = value => {
      const timestamp = Date.parse(value || '');
      if (!Number.isFinite(timestamp)) return '';
      const date = new Date(timestamp);
      return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };

    const dateTimeIso = value => {
      if (!value) return null;
      const timestamp = new Date(value).getTime();
      return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
    };

    const dateLabel = value => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? 'Ngày chưa rõ' : date.toLocaleString('vi-VN');
    };

    const defaultWorkflow = () => ({
      status: 'new',
      priority: 'normal',
      assignee_name: '',
      follow_up_at: null,
      internal_notes: '',
      dispatch_status: 'unplanned',
      vehicle_id: null,
      driver_id: null,
      pickup_at: null,
      delivery_at: null
    });

    const workflowPayload = (quote, changes) => ({
      quote_request_id: String(quote.id),
      ...defaultWorkflow(),
      ...quote.workflow,
      ...changes,
      updated_by: adminUser.id
    });

    const selectOptions = (items, placeholder, labelFor, selectedId) => {
      const options = [['', placeholder]];
      const activeItems = items.filter(item => item.is_active);
      const current = items.find(item => item.id === selectedId);
      const choices = activeItems.includes(current) || !current ? activeItems : [...activeItems, current];
      choices.forEach(item => options.push([item.id, labelFor(item) + (item.is_active ? '' : ' · Ngừng hoạt động')]));
      return options;
    };

    const renderHistory = quote => {
      const details = el('details', 'admin-history');
      details.appendChild(el('summary', '', 'Lịch sử cập nhật'));
      const list = el('ul', 'admin-history-list');
      const entries = activities.filter(item => item.quote_request_id === String(quote.id)).slice(0, 6);
      if (!entries.length) {
        list.appendChild(el('li', '', 'Chưa có cập nhật nào được ghi nhận.'));
      } else {
        entries.forEach(item => {
          const row = el('li');
          row.appendChild(el('span', '', historyLabels[item.event_type] || 'Cập nhật'));
          row.appendChild(el('time', '', dateLabel(item.created_at)));
          if (!['internal_note', 'created'].includes(item.event_type) && item.new_value) {
            let value = item.new_value;
            if (item.event_type === 'status') value = statusLabels[value] || value;
            if (item.event_type === 'dispatch_status') value = dispatchLabels[value] || value;
            if (item.event_type === 'priority') {
              value = ({ low: 'Thấp', normal: 'Bình thường', urgent: 'Cần xử lý gấp' })[value] || value;
            }
            if (item.event_type === 'vehicle') {
              const vehicle = vehicles.find(record => record.id === value);
              value = vehicle ? vehicle.plate_number : 'Xe đã thay đổi';
            }
            if (item.event_type === 'driver') {
              const driver = drivers.find(record => record.id === value);
              value = driver ? driver.full_name : 'Tài xế đã thay đổi';
            }
            if (['follow_up', 'pickup', 'delivery'].includes(item.event_type) && Date.parse(value)) {
              value = dateLabel(value);
            }
            row.appendChild(el('span', '', '→ ' + value));
          }
          list.appendChild(row);
        });
      }
      details.appendChild(list);
      return details;
    };

    const renderCrmCard = quote => {
      const workflow = quote.workflow;
      const card = el('article', 'admin-work-card');
      card.dataset.quoteId = String(quote.id);
      const overdue = workflow.follow_up_at && Date.parse(workflow.follow_up_at) < Date.now() &&
        !['won', 'lost'].includes(workflow.status);
      card.dataset.overdue = overdue ? 'true' : 'false';
      const head = el('div', 'admin-card-head');
      const identity = el('div');
      identity.appendChild(el('strong', '', quote.contact_name || 'Khách hàng'));
      const digits = String(quote.phone || '').replace(/[^\d+]/g, '');
      const phone = el('a', 'admin-card-phone', quote.phone || 'Chưa có số điện thoại');
      if (/^\+?\d{5,20}$/.test(digits)) phone.href = 'tel:' + digits;
      else phone.removeAttribute('href');
      identity.appendChild(document.createElement('br'));
      identity.appendChild(phone);
      head.append(identity, el('time', 'admin-card-date', dateLabel(quote.created_at)));
      card.appendChild(head);
      card.appendChild(el('p', 'admin-card-route',
        [quote.origin, quote.destination].filter(Boolean).join(' → ') || 'Chưa cung cấp tuyến'));
      card.appendChild(el('p', 'admin-card-cargo', quote.cargo_details || 'Chưa có thông tin hàng hóa'));
      if (quote.notes) {
        card.appendChild(el('p', 'admin-card-cargo', 'Ghi chú khách: ' + quote.notes));
      }

      const fields = el('div', 'admin-card-fields');
      fields.appendChild(makeSelect('Trạng thái', 'status', statuses.map(value => [value, statusLabels[value]]), workflow.status));
      fields.appendChild(makeSelect('Ưu tiên', 'priority', [
        ['low', 'Thấp'], ['normal', 'Bình thường'], ['urgent', 'Cần xử lý gấp']
      ], workflow.priority));
      fields.appendChild(textControl('Người phụ trách', 'assignee_name', workflow.assignee_name, {
        placeholder: 'Tên người phụ trách'
      }));
      fields.appendChild(textControl('Nhắc follow-up', 'follow_up_at', dateTimeValue(workflow.follow_up_at), {
        type: 'datetime-local'
      }));
      fields.appendChild(textControl('Ghi chú nội bộ', 'internal_notes', workflow.internal_notes, {
        multiline: true, wide: true, placeholder: 'Chỉ admin nhìn thấy'
      }));
      card.appendChild(fields);
      const actions = el('div', 'admin-card-actions');
      if (quote.phone) {
        const copyPhone = el('button', 'admin-copy-contact', 'Sao chép số điện thoại');
        copyPhone.type = 'button';
        copyPhone.dataset.phone = quote.phone;
        actions.appendChild(copyPhone);
      }
      const save = el('button', 'admin-save', 'Lưu cập nhật');
      save.type = 'button';
      save.dataset.action = 'save-crm';
      actions.appendChild(save);
      const feedback = el('span', 'admin-card-feedback');
      feedback.dataset.feedback = 'true';
      actions.appendChild(feedback);
      card.appendChild(actions);
      card.appendChild(renderHistory(quote));
      return card;
    };

    const crmMatches = quote => {
      const search = crmSearch.value.trim().toLocaleLowerCase('vi-VN');
      const fields = ['contact_name', 'phone', 'origin', 'destination', 'cargo_details', 'notes'];
      if (search && !fields.some(field => String(quote[field] || '').toLocaleLowerCase('vi-VN').includes(search))) return false;
      const now = new Date();
      const timestamp = Date.parse(quote.created_at);
      const period = crmPeriod.value;
      if (period === 'today' && timestamp < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) return false;
      if (period === '7days' && timestamp < now.getTime() - 7 * 86400000) return false;
      if (period === '30days' && timestamp < now.getTime() - 30 * 86400000) return false;
      return true;
    };

    const renderCrm = () => {
      const filtered = quotes.filter(crmMatches);
      visibleQuotes = filtered;
      statuses.forEach(status => {
        const column = crmBoard.querySelector(`[data-column-list="${status}"]`);
        const count = crmBoard.querySelector(`[data-column-count="${status}"]`);
        const matching = filtered.filter(quote => quote.workflow.status === status);
        count.textContent = String(matching.length);
        column.replaceChildren();
        if (!matching.length) {
          column.appendChild(el('p', 'admin-empty', filtered.length
            ? 'Không có yêu cầu trong trạng thái này.'
            : 'Không tìm thấy yêu cầu phù hợp.'));
          return;
        }
        matching.forEach(quote => column.appendChild(renderCrmCard(quote)));
      });
      exportButton.disabled = filtered.length === 0;
    };

    const renderDispatchCard = quote => {
      const workflow = quote.workflow;
      const card = el('article', 'admin-dispatch-card');
      card.dataset.quoteId = String(quote.id);
      const summary = el('div');
      summary.appendChild(el('h4', '', quote.contact_name || 'Khách hàng'));
      summary.appendChild(el('p', '', [quote.origin, quote.destination].filter(Boolean).join(' → ') || 'Chưa cung cấp tuyến'));
      summary.appendChild(el('p', '', `${quote.phone || 'Chưa có số điện thoại'} · ${statusLabels[workflow.status]}`));
      card.appendChild(summary);
      const fields = el('div', 'admin-dispatch-fields');
      fields.appendChild(makeSelect('Xe', 'vehicle_id', selectOptions(vehicles, 'Chọn xe', item =>
        `${item.plate_number} · ${item.vehicle_type}${item.capacity_kg ? ' · ' + Number(item.capacity_kg).toLocaleString('vi-VN') + ' kg' : ''}`,
      workflow.vehicle_id), workflow.vehicle_id));
      fields.appendChild(makeSelect('Tài xế', 'driver_id', selectOptions(drivers, 'Chọn tài xế', item =>
        `${item.full_name} · ${item.phone}`, workflow.driver_id), workflow.driver_id));
      fields.appendChild(makeSelect('Trạng thái chuyến', 'dispatch_status',
        Object.entries(dispatchLabels), workflow.dispatch_status));
      fields.appendChild(textControl('Lịch nhận hàng', 'pickup_at', dateTimeValue(workflow.pickup_at), { type: 'datetime-local' }));
      fields.appendChild(textControl('Lịch giao hàng', 'delivery_at', dateTimeValue(workflow.delivery_at), { type: 'datetime-local' }));
      card.appendChild(fields);
      const action = el('div', 'admin-dispatch-action');
      const save = el('button', 'admin-save', 'Lưu điều phối');
      save.type = 'button';
      save.dataset.action = 'save-dispatch';
      action.appendChild(save);
      card.appendChild(action);
      return card;
    };

    const renderDispatch = () => {
      dispatchList.replaceChildren();
      if (!vehicles.some(item => item.is_active) || !drivers.some(item => item.is_active)) {
        const notice = el('p', 'admin-empty',
          'Danh mục xe hoặc tài xế đang trống. Thêm dữ liệu thật trong tab “Xe & tài xế” để bật phân công.');
        dispatchList.appendChild(notice);
      }
      const term = dispatchSearch.value.trim().toLocaleLowerCase('vi-VN');
      const filter = dispatchFilter.value;
      const matching = quotes.filter(quote => {
        const workflow = quote.workflow;
        if (filter === 'open' && (workflow.status !== 'won' || ['delivered', 'cancelled'].includes(workflow.dispatch_status))) return false;
        if (filter !== 'open' && filter !== 'all' && workflow.dispatch_status !== filter) return false;
        const text = [quote.contact_name, quote.phone, quote.origin, quote.destination, quote.cargo_details]
          .join(' ').toLocaleLowerCase('vi-VN');
        return !term || text.includes(term);
      });
      if (!matching.length) {
        dispatchList.appendChild(el('p', 'admin-empty',
          filter === 'open'
            ? 'Chưa có yêu cầu đã chốt cần điều phối. Chuyển yêu cầu sang “Đã chốt” trong CRM.'
            : 'Không có yêu cầu phù hợp với bộ lọc.'));
      }
      matching.forEach(quote => dispatchList.appendChild(renderDispatchCard(quote)));
    };

    const renderDirectory = (container, items, type) => {
      container.replaceChildren();
      if (!items.length) {
        container.appendChild(el('p', 'admin-empty', 'Chưa có dữ liệu. Thêm bản ghi thật bằng biểu mẫu bên trái.'));
        return;
      }
      items.forEach(item => {
        const row = el('article', 'admin-directory-row');
        if (!item.is_active) row.dataset.inactive = 'true';
        const summary = el('div');
        if (type === 'vehicle') {
          summary.appendChild(el('strong', '', `${item.plate_number} · ${item.vehicle_type}`));
          summary.appendChild(el('span', '', item.capacity_kg ? `${Number(item.capacity_kg).toLocaleString('vi-VN')} kg tải trọng` : 'Chưa ghi tải trọng'));
        } else {
          summary.appendChild(el('strong', '', item.full_name));
          summary.appendChild(el('span', '', [item.phone, item.license_class].filter(Boolean).join(' · ')));
        }
        const toggle = el('button', 'admin-fleet-toggle', item.is_active ? 'Ngừng hoạt động' : 'Kích hoạt');
        toggle.type = 'button';
        toggle.dataset.fleetType = type;
        toggle.dataset.fleetId = item.id;
        row.append(summary, toggle);
        container.appendChild(row);
      });
    };

    const localDateKey = date => [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');

    const renderAnalytics = () => {
      const values = analytics;
      const total = Number(values.total_requests || 0);
      const won = Number(values.won_requests || 0);
      $('analyticsTotal').textContent = String(total);
      $('analyticsMonth').textContent = String(values.last_30_days || 0);
      $('analyticsWon').textContent = String(won);
      $('analyticsOverdue').textContent = String(values.overdue_follow_ups || 0);
      $('analyticsUnassigned').textContent = String(values.unassigned_requests || 0);
      $('analyticsConversion').textContent = total
        ? `Tỷ lệ chốt ${((won / total) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
        : 'Chưa có dữ liệu để tính tỷ lệ';

      const chart = $('adminDailyChart');
      chart.replaceChildren();
      if (!dailyAnalytics.length) {
        chart.appendChild(el('p', 'admin-empty', 'Chưa có yêu cầu trong 30 ngày gần nhất.'));
      } else {
        const dayMap = new Map(dailyAnalytics.map(item => [String(item.activity_date), item]));
        const today = new Date();
        const days = Array.from({ length: 30 }, (_, index) => {
          const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (29 - index));
          return { key: localDateKey(date), date, value: dayMap.get(localDateKey(date)) || { request_count: 0, won_count: 0 } };
        });
        const max = Math.max(1, ...days.map(day => Number(day.value.request_count || 0)));
        days.forEach(day => {
          const group = el('div', 'admin-day-bar');
          const track = el('div', 'admin-day-bar-track');
          const requests = Number(day.value.request_count || 0);
          const closed = Number(day.value.won_count || 0);
          const totalBar = el('span', 'admin-day-bar-fill');
          totalBar.style.height = requests ? Math.max(4, (requests / max) * 100) + '%' : '0%';
          const wonBar = el('span', 'admin-day-bar-fill');
          wonBar.dataset.won = 'true';
          wonBar.style.height = closed ? Math.max(4, (closed / max) * 100) + '%' : '0%';
          track.append(totalBar, wonBar);
          const date = el('time', '', day.date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }));
          date.dateTime = day.key;
          group.setAttribute('aria-label', `${day.key}: ${requests} yêu cầu, ${closed} đã chốt`);
          group.append(track, date);
          chart.appendChild(group);
        });
      }

      const table = $('adminRouteTable');
      table.replaceChildren();
      if (!routeAnalytics.length) {
        const row = el('tr');
        const cell = el('td', '', 'Chưa có dữ liệu tuyến trong 30 ngày gần nhất.');
        cell.colSpan = 3;
        row.appendChild(cell);
        table.appendChild(row);
      } else {
        routeAnalytics.forEach(route => {
          const row = el('tr');
          const name = el('td', '', `${route.origin} → ${route.destination}`);
          const requests = el('td', '', String(route.request_count));
          const closed = el('td', '', String(route.won_count));
          row.append(name, requests, closed);
          table.appendChild(row);
        });
      }
    };

    const renderWorkspace = () => {
      renderCrm();
      renderDispatch();
      renderDirectory(vehicleDirectory, vehicles, 'vehicle');
      renderDirectory(driverDirectory, drivers, 'driver');
      renderAnalytics();
    };

    const loadWorkspace = async (silent) => {
      if (!isAdmin || isLoading) return false;
      isLoading = true;
      refreshButton.disabled = true;
      refreshButton.setAttribute('aria-busy', 'true');
      if (!silent) setStatus('Đang tải dữ liệu vận hành...', 'info');
      try {
        const requestResult = await client.from('quote_requests')
          .select('id,contact_name,phone,origin,destination,cargo_details,notes,created_at')
          .order('created_at', { ascending: false }).limit(100);
        if (requestResult.error) throw requestResult.error;
        const requestRows = requestResult.data || [];
        const requestIds = requestRows.map(quote => String(quote.id));
        const workflowQuery = requestIds.length
          ? client.from('admin_quote_workflows').select('*').in('quote_request_id', requestIds)
          : Promise.resolve({ data: [], error: null });
        const activityQuery = requestIds.length
          ? client.from('admin_quote_activity').select('quote_request_id,event_type,new_value,created_at')
            .in('quote_request_id', requestIds).order('created_at', { ascending: false }).limit(300)
          : Promise.resolve({ data: [], error: null });
        const results = await Promise.all([
          workflowQuery,
          client.from('admin_fleet_vehicles').select('*').order('plate_number', { ascending: true }),
          client.from('admin_fleet_drivers').select('*').order('full_name', { ascending: true }),
          activityQuery,
          client.from('admin_quote_analytics').select('*').limit(1),
          client.from('admin_quote_daily_analytics').select('*').order('activity_date', { ascending: true }),
          client.from('admin_quote_route_analytics').select('*').order('request_count', { ascending: false }).limit(10)
        ]);
        results.forEach(result => { if (result.error) throw result.error; });
        const workflowById = new Map((results[0].data || []).map(item => [String(item.quote_request_id), item]));
        quotes = requestRows.map(quote => ({
          ...quote,
          workflow: { ...defaultWorkflow(), ...(workflowById.get(String(quote.id)) || {}) }
        }));
        vehicles = results[1].data || [];
        drivers = results[2].data || [];
        activities = results[3].data || [];
        analytics = (results[4].data && results[4].data[0]) || {};
        dailyAnalytics = results[5].data || [];
        routeAnalytics = results[6].data || [];
        renderWorkspace();
        if (!silent) setStatus(`Đã tải ${quotes.length} yêu cầu gần nhất.`, 'success');
        return true;
      } catch (error) {
        console.error('Admin operations workspace could not be loaded.', error);
        setStatus(errorText(error), 'error');
        return false;
      } finally {
        isLoading = false;
        refreshButton.disabled = false;
        refreshButton.removeAttribute('aria-busy');
      }
    };

    const saveWorkflow = async (quote, changes, button) => {
      if (!isAdmin || !quote) return;
      const originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = 'Đang lưu...';
      try {
        const payload = workflowPayload(quote, changes);
        const { error } = await client.from('admin_quote_workflows')
          .upsert(payload, { onConflict: 'quote_request_id' });
        if (error) throw error;
        quote.workflow = { ...quote.workflow, ...payload };
        setStatus('Đã lưu thay đổi cho ' + (quote.contact_name || 'yêu cầu') + '.', 'success');
        renderWorkspace();
        const loaded = await loadWorkspace(true);
        if (!loaded) setStatus('Đã lưu thành công; một số bảng chưa làm mới được. Hãy tải lại để đồng bộ.', 'error');
      } catch (error) {
        console.error('Admin quote workflow could not be saved.', error);
        setStatus(errorText(error), 'error');
        button.disabled = false;
        button.textContent = originalLabel;
      }
    };

    const readCrmChanges = card => ({
      status: card.querySelector('[data-field="status"]').value,
      priority: card.querySelector('[data-field="priority"]').value,
      assignee_name: card.querySelector('[data-field="assignee_name"]').value.trim() || null,
      follow_up_at: dateTimeIso(card.querySelector('[data-field="follow_up_at"]').value),
      internal_notes: card.querySelector('[data-field="internal_notes"]').value.trim()
    });

    const readDispatchChanges = card => ({
      vehicle_id: card.querySelector('[data-field="vehicle_id"]').value || null,
      driver_id: card.querySelector('[data-field="driver_id"]').value || null,
      dispatch_status: card.querySelector('[data-field="dispatch_status"]').value,
      pickup_at: dateTimeIso(card.querySelector('[data-field="pickup_at"]').value),
      delivery_at: dateTimeIso(card.querySelector('[data-field="delivery_at"]').value)
    });

    const csvCell = value => {
      let text = String(value == null ? '' : value);
      if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };

    const exportCsv = () => {
      if (!visibleQuotes.length) return;
      try {
        const headers = ['Thời gian', 'Tên liên hệ', 'Số điện thoại', 'Điểm nhận', 'Điểm giao',
          'Hàng hóa', 'Trạng thái', 'Ưu tiên', 'Phụ trách', 'Nhắc follow-up', 'Ghi chú nội bộ'];
        const rows = visibleQuotes.map(quote => [
          dateLabel(quote.created_at), quote.contact_name, quote.phone, quote.origin, quote.destination,
          quote.cargo_details, statusLabels[quote.workflow.status], quote.workflow.priority,
          quote.workflow.assignee_name, quote.workflow.follow_up_at, quote.workflow.internal_notes
        ]);
        const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = el('a');
        link.href = url;
        link.download = 'vkl-crm-' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(`Đã xuất ${visibleQuotes.length} yêu cầu ra CSV.`, 'success');
      } catch (error) {
        console.error('Admin CRM export failed.', error);
        setStatus('Không xuất được CSV. Vui lòng thử lại.', 'error');
      }
    };

    const setTab = tab => {
      const name = tab.dataset.adminTab;
      tabs.forEach(item => {
        const selected = item === tab;
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
      });
      panels.forEach(panel => {
        const selected = panel.dataset.adminPanel === name;
        panel.classList.toggle('is-active', selected);
        panel.hidden = !selected;
      });
    };

    const addDirectoryRecord = async (event, form, table, submitLabel) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('button[type="submit"]');
      const originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = 'Đang lưu...';
      const values = new FormData(form);
      const record = Object.fromEntries([...values.entries()].map(([key, value]) => [key, String(value).trim()]));
      if (Object.prototype.hasOwnProperty.call(record, 'capacity_kg')) {
        record.capacity_kg = record.capacity_kg === '' ? null : Number(record.capacity_kg);
      }
      try {
        const { error } = await client.from(table).insert(record);
        if (error) throw error;
        form.reset();
        setStatus(submitLabel + ' đã được thêm vào danh mục.', 'success');
        await loadWorkspace(true);
      } catch (error) {
        console.error('Fleet directory record could not be saved.', error);
        setStatus(error && error.code === '23505'
          ? 'Bản ghi bị trùng. Kiểm tra biển số xe hoặc thông tin đã nhập.'
          : errorText(error), 'error');
      } finally {
        button.disabled = false;
        button.textContent = originalLabel;
      }
    };

    const toggleDirectoryRecord = async (event, table, type) => {
      const button = event.target.closest('[data-fleet-type]');
      if (!button || button.dataset.fleetType !== type) return;
      const items = type === 'vehicle' ? vehicles : drivers;
      const item = items.find(record => record.id === button.dataset.fleetId);
      if (!item) return;
      button.disabled = true;
      try {
        const { error } = await client.from(table)
          .update({ is_active: !item.is_active }).eq('id', item.id);
        if (error) throw error;
        setStatus(item.is_active ? 'Đã ngừng hoạt động bản ghi.' : 'Đã kích hoạt bản ghi.', 'success');
        await loadWorkspace(true);
      } catch (error) {
        console.error('Fleet directory record could not be updated.', error);
        setStatus(errorText(error), 'error');
        button.disabled = false;
      }
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => setTab(tab));
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        setTab(tabs[next]);
        tabs[next].focus();
      });
    });
    closeButton.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    refreshButton.addEventListener('click', () => loadWorkspace(false));
    crmSearch.addEventListener('input', renderCrm);
    crmPeriod.addEventListener('change', renderCrm);
    dispatchSearch.addEventListener('input', renderDispatch);
    dispatchFilter.addEventListener('change', renderDispatch);
    exportButton.addEventListener('click', exportCsv);
    crmBoard.addEventListener('click', async event => {
      const copyButton = event.target.closest('.admin-copy-contact');
      if (copyButton) {
        try {
          await navigator.clipboard.writeText(copyButton.dataset.phone || '');
          setStatus('Đã sao chép số điện thoại.', 'success');
        } catch (error) {
          console.error('Admin contact number could not be copied.', error);
          setStatus('Không sao chép được số điện thoại. Hãy chọn và sao chép thủ công.', 'error');
        }
        return;
      }
      const button = event.target.closest('[data-action="save-crm"]');
      if (!button) return;
      const card = button.closest('[data-quote-id]');
      const quote = quotes.find(item => String(item.id) === card.dataset.quoteId);
      await saveWorkflow(quote, readCrmChanges(card), button);
    });
    dispatchList.addEventListener('click', async event => {
      const button = event.target.closest('[data-action="save-dispatch"]');
      if (!button) return;
      const card = button.closest('[data-quote-id]');
      const quote = quotes.find(item => String(item.id) === card.dataset.quoteId);
      await saveWorkflow(quote, readDispatchChanges(card), button);
    });
    vehicleForm.addEventListener('submit', event =>
      addDirectoryRecord(event, vehicleForm, 'admin_fleet_vehicles', 'Xe'));
    driverForm.addEventListener('submit', event =>
      addDirectoryRecord(event, driverForm, 'admin_fleet_drivers', 'Tài xế'));
    vehicleDirectory.addEventListener('click', event =>
      toggleDirectoryRecord(event, 'admin_fleet_vehicles', 'vehicle'));
    driverDirectory.addEventListener('click', event =>
      toggleDirectoryRecord(event, 'admin_fleet_drivers', 'driver'));
    openAdmin.addEventListener('click', () => {
      userMenu.open = false;
      if (!isAdmin) return;
      dialog.showModal();
      loadWorkspace(false);
    });
    signOutButton.addEventListener('click', async () => {
      signOutButton.disabled = true;
      signOutButton.textContent = 'Đang đăng xuất...';
      userMenuStatus.textContent = '';
      try {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw error;
        location.replace('cutora.html');
      } catch (error) {
        console.error('Supabase sign-out failed.', error);
        userMenuStatus.textContent = 'Chưa đăng xuất được. Vui lòng thử lại.';
        signOutButton.disabled = false;
        signOutButton.textContent = 'Đăng xuất';
      }
    });

    (async () => {
      try {
        client = getClient();
        client.auth.onAuthStateChange((_event, session) => showSession(session));
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        showSession(data.session);
      } catch (error) {
        console.error('Supabase session could not be loaded.', error);
        loginLink.hidden = false;
        userMenu.hidden = true;
      }
    })();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAdmin, { once: true });
  } else {
    initializeAdmin();
  }
})();
